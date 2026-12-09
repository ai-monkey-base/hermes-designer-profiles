require 'digest'
require 'fileutils'
require 'json'
require 'open3'
require 'pathname'
require 'tmpdir'
require 'yaml'

def manifest(directory)
  YAML.safe_load(File.read(directory.join('distribution.yaml')))
end

def package_manifest(directory)
  manifest(directory).reject { |key, _| %w[source installed_at].include?(key) }
end

def owned_paths(manifest)
  manifest.fetch('distribution_owned').map do |path|
    parts = path.split('/', -1)
    if parts.empty? || parts.any? { |part| part.empty? || part == '.' || part == '..' || part.include?("\\") }
      abort "Invalid managed path: #{path.inspect}"
    end
    path
  end
end

def skill_dirs(profile)
  Dir.glob(profile.join('skills', '*', 'SKILL.md').to_s).map { |file| File.basename(File.dirname(file)) }
end

def payload(path)
  return nil if path.symlink?
  return ['file', Digest::SHA256.file(path).hexdigest, path.stat.mode & 0o111] if path.file?
  return nil unless path.directory?

  entries = path.children.sort.map { |child| [child.basename.to_s, payload(child)] }
  return nil if entries.any? { |_, content| content.nil? }

  ['directory', entries]
end

def verify_payload(source, saved, paths, role)
  paths.each do |path|
    expected = payload(saved.join(path))
    abort "Managed file differs from backup for #{role}: #{path}" unless expected && payload(source.join(path)) == expected
  end
end

def export_reference(repo, revision, target)
  commit, status = Open3.capture2('git', '-C', repo, 'rev-parse', '--verify', "#{revision}^{commit}")
  abort "Unverified P5 revision: #{revision}" unless status.success? && commit.strip == revision
  archive = ['git', '-C', repo, 'archive', '--format=tar', revision, 'profiles']
  unpack = ['tar', '-xf', '-', '-C', target.to_s]
  abort 'Could not extract the verified P5 reference' unless Open3.pipeline(archive, unpack).all?(&:success?)
end

def owned_orphan?(reference, role, path, live_file)
  profile = reference.join('profiles', role)
  return false unless owned_paths(manifest(profile)).include?(path)

  expected = payload(profile.join(path))
  expected && payload(live_file) == expected
end

def present?(path)
  path.exist? || path.symlink?
end

def fingerprint(path)
  content = payload(path)
  Digest::SHA256.hexdigest(JSON.generate(content)) if content
end

def prepare_backup(backup, repo, revision, home, roles)
  abort 'Expected a full P5 commit SHA' unless revision.match?(/\A[0-9a-f]{40}\z/)
  abort "Backup already exists: #{backup}" if present?(backup)
  Dir.mktmpdir('studio-p5-reference-') do |reference|
    reference = Pathname.new(reference)
    export_reference(repo.to_s, revision, reference)
    staging = Pathname.new(Dir.mktmpdir('.rollback-', backup.dirname.to_s))
    begin
      inventory = roles.to_h do |role|
        profile = home.join('profiles', role)
        abort "Unexpected profile location for #{role}" unless profile.realpath == profile
        installed = manifest(profile)
        source = Pathname.new(installed.fetch('source')).realpath
        abort "Source manifest differs from installed #{role}" unless package_manifest(profile) == package_manifest(source)
        previous = owned_paths(installed)
        verify_payload(source, profile, previous - %w[config.yaml distribution.yaml], role)
        saved = staging.join('profiles', role)
        (previous | %w[config.yaml distribution.yaml]).each do |path|
          from = profile.join(path)
          abort "Cannot archive #{role}: #{path}" unless payload(from) && from.realpath == from
          to = saved.join(path)
          FileUtils.mkdir_p(to.dirname)
          FileUtils.cp_r(from, to, preserve: true)
        end
        upcoming = owned_paths(manifest(reference.join('profiles', role)))
        [role, { 'source' => source.to_s, 'next_source' => repo.join('profiles', role).to_s, 'affected' => previous | upcoming }]
      end
      staging.join('inventory.json').write(JSON.pretty_generate(
        'home' => home.to_s, 'p5_sha' => revision, 'roles' => inventory
      ) + "\n")
      File.rename(staging, backup)
    ensure
      FileUtils.remove_entry(staging) if staging.exist?
    end
  end
end

home = Pathname.new(ENV.fetch('HERMES_HOME')).realpath
roles = %w[design-critic design-director frontend-engineer visual-designer]
if ARGV.first == '--prepare'
  destination = Pathname.new(ARGV.fetch(1)).expand_path
  repo = Pathname.new(ARGV.fetch(2)).realpath
  revision = ARGV[3] || Open3.capture2('git', '-C', repo.to_s, 'rev-parse', 'HEAD').first.strip
  prepare_backup(destination, repo, revision, home, roles)
  puts "Prepared backup for #{home}: #{destination}"
  exit
end

backup = Pathname.new(ARGV.fetch(0)).realpath
inventory_file = File.open(backup.join('inventory.json'))
abort 'This backup already has a running rollback' unless inventory_file.flock(File::LOCK_EX | File::LOCK_NB)
receipt = JSON.parse(inventory_file.read)
abort 'Backup is missing its original Hermes Home' unless receipt['home']
abort "Backup belongs to a different Hermes Home: #{receipt['home']}" unless receipt['home'] == home.to_s
inventory = receipt.fetch('roles')
abort 'Expected the four Studio profiles in the backup' unless inventory.keys.sort == roles
hermes = ENV.fetch('STUDIO_HERMES', 'hermes')
reference_dir = nil
if ARGV[1]
  revision = ARGV[2] || receipt.fetch('p5_sha')
  abort 'Expected a full P5 commit SHA' unless revision.match?(/\A[0-9a-f]{40}\z/)
  reference_dir = Pathname.new(Dir.mktmpdir('studio-p5-reference-'))
  at_exit { FileUtils.remove_entry(reference_dir) }
  export_reference(ARGV[1], revision, reference_dir)
end
retired_archives = backup.children.select { |path| path.directory? && path.basename.to_s.start_with?('retired-') }
pending_archives = retired_archives.select { |archive| archive.join('pending.json').file? }
abort 'Multiple unfinished rollback archives' if pending_archives.size > 1
retired = pending_archives.first
journal = JSON.parse(retired.join('pending.json').read) if retired
abort 'Pending rollback belongs to a different Hermes Home' if journal && journal.fetch('home') != home.to_s

plans = roles.map do |role|
  profile = home.join('profiles', role)
  saved = backup.join('profiles', role)
  record = inventory.fetch(role)
  source = Pathname.new(record.fetch('source')).realpath
  previous = package_manifest(saved)
  abort "Source manifest differs from backup for #{role}" unless package_manifest(source) == previous
  abort "Missing backup config for #{role}" unless saved.join('config.yaml').file?
  abort "Unexpected profile location for #{role}" unless profile.realpath == profile

  previous_paths = owned_paths(previous)
  previous_payload = previous_paths - ['config.yaml', 'distribution.yaml']
  verify_payload(source, saved, previous_payload, role)
  recorded_paths = owned_paths('distribution_owned' => record.fetch('affected'))
  installed = manifest(profile)
  if record['next_source'] && ![source.to_s, record['next_source']].include?(installed.fetch('source'))
    abort "Profile Source is outside the backup for #{role}"
  end
  live_paths = owned_paths(installed)
  abort "Profile has managed paths outside the backup for #{role}" unless (live_paths - recorded_paths).empty?
  added = recorded_paths - previous_paths - ['distribution.yaml']
  added.each do |path|
    overlaps = previous_paths.any? { |old| old.start_with?(path + '/') || path.start_with?(old + '/') }
    abort "Overlapping managed paths for #{role}: #{path}" if overlaps
    unless path.start_with?('skills/', 'integrations/')
      abort "Unexpected new managed path for #{role}: #{path}"
    end
    parent = profile.join(path).dirname
    abort "Managed parent escapes #{role}: #{path}" if parent.exist? && parent.realpath != parent
  end
  if journal
    pending = journal.fetch('paths').fetch(role)
    abort "Unexpected paths in pending rollback for #{role}" unless (pending.keys - added).empty?
    to_retire = pending.reject do |path, expected|
      live_file = profile.join(path)
      archived = retired.join(role, path)
      moved = present?(archived)
      abort "Pending rollback has both live and archived copies for #{role}: #{path}" if moved && present?(live_file)
      observed = fingerprint(moved ? archived : live_file)
      abort "Pending rollback path changed for #{role}: #{path}" unless observed && observed == expected
      moved
    end
  else
    to_retire = added.each_with_object({}) do |path, selection|
      live_file = profile.join(path)
      next unless present?(live_file)
      was_retired = retired_archives.any? { |archive| present?(archive.join(role, path)) }
      if live_paths.include?(path)
        abort "Use a fresh backup for the new installation of #{role}" if was_retired
      elsif was_retired
        warn "#{role}: kept replacement for archived path: #{path}"
        next
      elsif reference_dir.nil?
        abort "Unverified remaining path for #{role}: #{path}. Rerun with the verified P5 Git Source."
      elsif !owned_orphan?(reference_dir, role, path, live_file)
        warn "#{role}: kept path without P5 ownership evidence: #{path}"
        next
      end
      selection[path] = fingerprint(live_file) || abort("Cannot fingerprint managed path for #{role}: #{path}")
    end
  end
  retired_skills = to_retire.keys.map { |path| path[%r{\Askills/([^/]+)\z}, 1] }.compact
  previous_skills = previous_paths.map { |path| path[%r{\Askills/([^/]+)\z}, 1] }.compact
  expected = (skill_dirs(profile) - retired_skills + previous_skills).uniq.sort
  [role, profile, saved, source, previous, previous_payload, to_retire, expected]
end

unless retired
  retired = Pathname.new(Dir.mktmpdir('retired-', backup.to_s))
  paths = plans.to_h { |role, _, _, _, _, _, added, _| [role, added] }
  temporary = retired.join('.pending.json')
  temporary.write(JSON.pretty_generate('home' => home.to_s, 'paths' => paths) + "\n")
  File.rename(temporary, retired.join('pending.json'))
end
plans.each do |role, profile, saved, source, previous, previous_payload, added, expected|
  puts "#{role}: restore #{previous.fetch('version')} and move #{added.length} added paths"
  unless system(hermes, 'profile', 'install', source.to_s, '--name', role, '--force', '--yes')
    abort "Hermes install failed for #{role}"
  end
  abort "Unexpected distribution for #{role}" unless package_manifest(profile) == previous
  verify_payload(profile, saved, previous_payload, role)
  FileUtils.cp(saved.join('config.yaml'), profile.join('config.yaml'), preserve: true)
  added.each do |path, expected_fingerprint|
    from = profile.join(path)
    abort "Managed path changed during rollback for #{role}: #{path}" unless fingerprint(from) == expected_fingerprint
    target = retired.join(role, path)
    abort "Archive already contains #{role}: #{path}" if present?(target)
    FileUtils.mkdir_p(target.dirname)
    FileUtils.mv(from, target)
  end
  abort "Unexpected Skill catalog for #{role}" unless skill_dirs(profile).sort == expected
  info, status = Open3.capture2(hermes, 'profile', 'info', role)
  abort "Unexpected Source for #{role}" unless status.success? && info.lines.any? { |line| line.match?(/^Source:\s/) && line.split(':', 2).last.strip == source.to_s }
  puts "#{role}: verified Source, version, and #{expected.length} Skills"
end

File.rename(retired.join('pending.json'), retired.join('completed.json'))
puts "Moved managed paths to #{retired}"
