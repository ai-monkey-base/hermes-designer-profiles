require 'pathname'
require 'rbconfig'
require 'securerandom'
require 'tempfile'
require 'yaml'

ALIAS = 'review-files-scoped'.freeze
READ_TOOLS = %w[read_text_file read_multiple_files read_media_file].freeze
GRANTS = READ_TOOLS.map { |tool| "mcp:#{ALIAS}/#{tool}" }.freeze
DISABLED = %w[terminal file browser code_execution computer_use desktop vision video].freeze
SKILL_ROOTS = %w[hallmark-audit impeccable-critique review-animations web-design-guidelines].freeze

home_arg, action, board, task, *arguments = ARGV
evidence = arguments.shift(2).last if action == 'open' && arguments.first == '--evidence'
valid_owner = board&.match?(/\A[a-z0-9][a-z0-9_-]*\z/) && task&.match?(/\At_[a-z0-9]+\z/)
unless home_arg && (%w[open serve].include?(action) && valid_owner && !arguments.empty? ||
                    action == 'close' && valid_owner && arguments.empty? ||
                    action == 'restrict' && board.nil?)
  abort 'Usage: studio-review-access.rb <HERMES_HOME> restrict | open <board> <task-id> [--evidence <request.json>] <review.json|package.json> [...] | close <board> <task-id>'
end

home = Pathname(home_arg).realpath
critic = home.join('profiles', 'design-critic')
config = critic.join('config.yaml')
abort 'Expected the named design-critic profile' unless config.file? && config.realpath == config

File.open(critic.join('.studio-review-access.lock'), File::RDWR | File::CREAT, 0600) do |lock|
  if action == 'serve'
    lock.flock(File::LOCK_SH)
  else
    abort 'A scoped review session is still connected' unless lock.flock(File::LOCK_EX | File::LOCK_NB)
  end
  before = config.binread
  data = YAML.safe_load(before, aliases: true)
  servers = data['mcp_servers'] ||= {}
  scoped = servers[ALIAS]
  if action == 'serve'
    abort 'Scoped review requires the assigned managed Kanban card' unless
      ENV['STUDIO_REVIEW_BOARD'] == board && ENV['STUDIO_REVIEW_TASK'] == task &&
      ENV['STUDIO_REVIEW_RUN']&.match?(/\A[1-9][0-9]*\z/)
    abort 'Scoped review access expired' unless scoped && scoped['args'].drop(3) == [board, task, *arguments]
    _token, command, *dirs = arguments
    exit(system(command, '--read-only', '--confine-roots', *dirs) ? 0 : 1)
  end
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
    dirs = arguments.map do |artifact|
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
    if evidence
      manifests = arguments.map { |artifact| Pathname(artifact).expand_path.to_s }
                           .select { |artifact| File.basename(artifact) == 'review.json' }
      preflight = File.join(__dir__, 'studio-review-preflight.mjs')
      abort 'Scoped review preflight failed; access was not opened' unless
        system('node', preflight, File.expand_path(evidence), home.to_s, board, task, command.to_s, *manifests)
    end
    skills = SKILL_ROOTS.map { |name| critic.join('skills', name) }.select(&:directory?).map(&:to_s)
    servers[ALIAS] = {
      'enabled' => true, 'command' => RbConfig.ruby,
      'cwd' => home.to_s,
      'args' => [File.realpath(__FILE__), home.to_s, 'serve', board, task, SecureRandom.hex(16),
                 command.to_s, *(dirs + skills).uniq],
      'env' => { 'STUDIO_REVIEW_BOARD' => '${HERMES_KANBAN_BOARD}', 'STUDIO_REVIEW_TASK' => '${HERMES_KANBAN_TASK}',
                 'STUDIO_REVIEW_RUN' => '${HERMES_KANBAN_RUN_ID}' },
      'trust' => 'untrusted', 'tools' => { 'include' => READ_TOOLS, 'prompts' => false, 'resources' => false }
    }
    data['command_allowlist'] = approvals | GRANTS
    surfaces['cli'] = ['kanban', "mcp-#{ALIAS}"]
  elsif action == 'close'
    abort 'Scoped review belongs to a different card or an older access setup' unless scoped &&
      scoped['args'][2, 3] == ['serve', board, task]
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
