require 'digest'
require 'json'
require 'open3'
require 'pathname'
require 'yaml'

ROLES = %w[design-director frontend-engineer design-critic visual-designer].freeze

def manifest(directory)
  YAML.safe_load(directory.join('distribution.yaml').read)
end

def digest(path)
  abort "Expected a regular file: #{path}" unless path.file? && path.realpath == path
  Digest::SHA256.file(path).hexdigest
end

def verify_git_file(checkout, relative_path, blobs)
  file = checkout.join(relative_path)
  data = file.binread if file.file? && file.realpath == file
  expected = blobs[relative_path]
  actual = Digest::SHA1.hexdigest("blob #{data.bytesize}\0".b + data) if data
  abort "Checkout differs from Git at #{relative_path}" unless expected && actual == expected
end

def files_below(directory)
  abort "Expected a directory: #{directory}" unless directory.directory? && directory.realpath == directory
  Dir.glob('**/*', File::FNM_DOTMATCH, base: directory.to_s)
     .select { |path| directory.join(path).file? }.sort
end

def owned_files(profile, spec)
  spec.fetch('distribution_owned').reject { |path| path == 'config.yaml' }.flat_map do |path|
    item = profile.join(path)
    if item.directory?
      files_below(item).map { |file| File.join(path, file) }
    else
      [path]
    end
  end.uniq
end

def verify_profile(name, checkout, home, mirrored, blobs)
  expected = checkout.join('profiles', name)
  prefix = "profiles/#{name}"
  installed = home.join('profiles', name)
  verify_git_file(checkout, "#{prefix}/distribution.yaml", blobs)
  spec = manifest(expected)
  receipt = manifest(installed)
  source = Pathname(receipt.fetch('source')).realpath
  abort "Unexpected Source for #{name}: #{source}" unless source == expected || mirrored
  abort "Source manifest differs for #{name}" unless manifest(source) == spec
  published = receipt.reject { |key, _| %w[source installed_at].include?(key) }
  abort "Installed manifest differs for #{name}" unless published == spec

  paths = owned_files(expected, spec)
  tracked = spec.fetch('distribution_owned').reject { |path| path == 'config.yaml' }.flat_map do |path|
    blobs.keys.select { |file| file == "#{prefix}/#{path}" || file.start_with?("#{prefix}/#{path}/") }
  end.map { |path| path.delete_prefix("#{prefix}/") }.uniq
  abort "Checkout inventory differs from Git for #{name}" unless paths.sort == tracked.sort
  paths.each do |path|
    verify_git_file(checkout, "#{prefix}/#{path}", blobs)
    checksum = digest(expected.join(path))
    abort "Source bytes differ for #{name}/#{path}" unless digest(source.join(path)) == checksum
    abort "Installed bytes differ for #{name}/#{path}" unless digest(installed.join(path)) == checksum
  end
  { role: name, version: spec.fetch('version'), source: source.to_s, verified_files: paths.length,
    config_sha256: digest(installed.join('config.yaml')) }
end

unless ARGV.length == 2 || (ARGV.length == 3 && ARGV[2] == '--mirrored-source')
  abort 'Usage: ruby scripts/verify-motion-release.rb <checkout> <HERMES_HOME> [--mirrored-source]'
end

checkout, home = ARGV.first(2).map { |path| Pathname(path).realpath }
revision, status = Open3.capture2('git', '-C', checkout.to_s, 'rev-parse', '--verify', 'HEAD')
abort 'Expected a Git checkout' unless status.success?
tree, status = Open3.capture2('git', '-C', checkout.to_s, 'ls-tree', '-r', '-z', revision.strip,
                            '--', 'profiles', 'config/tools.lock.yaml')
abort 'Could not read the committed inventory' unless status.success?
blobs = tree.split("\0").each_with_object({}) do |entry, inventory|
  metadata, path = entry.split("\t", 2)
  mode, type, hash = metadata.split
  inventory[path] = hash if type == 'blob' && %w[100644 100755].include?(mode)
end
roles = ROLES.map { |role| verify_profile(role, checkout, home, ARGV.length == 3, blobs) }

verify_git_file(checkout, 'config/tools.lock.yaml', blobs)
lock = YAML.safe_load(checkout.join('config/tools.lock.yaml').read)
skills = lock.fetch('skills').map do |skill, entry|
  role = entry.fetch('role')
  directory = home.join('profiles', role, 'skills', skill)
  files = entry.fetch('files', {})
  files.each do |path, expected|
    abort "Skill lock differs for #{skill}/#{path}" unless digest(directory.join(path)) == expected
  end
  tree = entry['tree_sha256']
  if tree
    records = files_below(directory).map { |path| "#{path}\0#{digest(directory.join(path))}\n" }
    abort "Skill tree differs for #{skill}" unless Digest::SHA256.hexdigest(records.join) == tree
  end
  { skill: skill, role: role, verified_files: files.length, tree_verified: !tree.nil? }
end

puts JSON.pretty_generate({ git_sha: revision.strip, roles: roles, skills: skills })
