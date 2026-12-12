require 'pathname'
require 'tempfile'
require 'yaml'

ALIAS = 'review-files-scoped'.freeze
READ_TOOLS = %w[read_text_file read_multiple_files read_media_file].freeze
GRANTS = READ_TOOLS.map { |tool| "mcp:#{ALIAS}/#{tool}" }.freeze
DISABLED = %w[terminal file browser code_execution computer_use desktop vision video].freeze
SKILL_ROOTS = %w[hallmark-audit impeccable-critique review-animations web-design-guidelines].freeze

home_arg, action, *artifacts = ARGV
unless home_arg && %w[restrict open close].include?(action) && (action == 'open' ? !artifacts.empty? : artifacts.empty?)
  abort 'Usage: ruby scripts/studio-review-access.rb <HERMES_HOME> restrict|close OR <HERMES_HOME> open <review.json|package.json> [...]'
end

home = Pathname(home_arg).realpath
critic = home.join('profiles', 'design-critic')
config = critic.join('config.yaml')
abort 'Expected the named design-critic profile' unless config.file? && config.realpath == config

File.open(critic.join('.studio-review-access.lock'), File::RDWR | File::CREAT, 0600) do |lock|
  lock.flock(File::LOCK_EX)
  before = config.binread
  data = YAML.safe_load(before, aliases: true)
  servers = data['mcp_servers'] ||= {}
  approvals = data['command_allowlist'] || []
  approvals = YAML.safe_load(approvals) if approvals.is_a?(String)
  abort 'Expected a list in command_allowlist' unless approvals.is_a?(Array) && approvals.all? { |item| item.is_a?(String) }
  agent = data['agent'] ||= {}
  agent['image_input_mode'] = 'native'
  agent['disabled_toolsets'] = Array(agent['disabled_toolsets']) | DISABLED
  surfaces = data['platform_toolsets'] ||= {}
  surfaces['cli'] = %w[kanban no_mcp]

  if action == 'open'
    abort 'Close the previous scoped review before opening another' if servers.key?(ALIAS) || !(approvals & GRANTS).empty?
    marker = Pathname(home.join('studio-review-sources.path').read.strip)
    abort 'Expected an absolute Studio review root' unless marker.absolute?
    root = marker.realpath
    dirs = artifacts.map do |artifact|
      path = Pathname(artifact).expand_path
      abort "Expected a published review or asset receipt: #{path}" unless
        %w[review.json package.json].include?(path.basename.to_s) && path.file? && path.realpath == path
      parent = path.dirname
      abort "Scope must be one published artifact directory under #{root}" unless
        parent.to_s.start_with?(root.to_s + File::SEPARATOR)
      parent.to_s
    end
    base = servers.fetch('review-files')
    command = Pathname(base.fetch('command'))
    abort 'Configure the local review-files executable first' unless base['enabled'] && command.absolute? && File.executable?(command)
    skills = SKILL_ROOTS.map { |name| critic.join('skills', name) }.select(&:directory?).map(&:to_s)
    servers[ALIAS] = {
      'enabled' => true, 'command' => command.to_s,
      'args' => ['--read-only', '--confine-roots'] + (dirs + skills).uniq,
      'trust' => 'untrusted', 'tools' => { 'include' => READ_TOOLS, 'prompts' => false, 'resources' => false }
    }
    data['command_allowlist'] = approvals | GRANTS
    surfaces['cli'] = ['kanban', "mcp-#{ALIAS}"]
  elsif action == 'close'
    servers.delete(ALIAS)
    data['command_allowlist'] = approvals - GRANTS
  elsif servers.key?(ALIAS)
    abort 'Close the scoped review before reconciling its baseline'
  end

  Tempfile.create(['.studio-review-access', '.yaml'], critic.to_s) do |updated|
    updated.write(YAML.dump(data))
    updated.flush
    abort 'Profile changed during review access setup' unless config.binread == before
    File.rename(updated.path, config.to_s)
  end
  puts(action == 'open' ? "Scoped review ready via #{ALIAS}" : "Critic CLI restricted: #{surfaces.fetch('cli').join(', ')}")
end
