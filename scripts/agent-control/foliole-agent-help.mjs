import {
  AGENT_CLI_CONTRACT_VERSION,
  AGENT_CLI_ROUTES,
  createAgentCliHelp
} from './foliole-agent-routes.mjs';
import { COMMAND_DETAILS, FLAG_DESCRIPTIONS, GROUP_LABELS } from './foliole-agent-help-text.mjs';
import { createOpenCommandHelp } from './foliole-agent-open-help.mjs';

const COMMON_OPTIONS = [
  { description: 'Show help without connecting to Foliole.', name: '--help, -h' },
  { description: 'Override the current Agent Control session descriptor path.', name: '--descriptor <path>' }
];

const EXIT_CODES = [
  { code: 0, meaning: 'Success.' },
  { code: 1, meaning: 'Foliole rejected the request.' },
  { code: 2, meaning: 'Invalid command or arguments.' },
  { code: 3, meaning: 'Foliole session or capability unavailable.' }
];

export function resolveAgentCliHelp(argv) {
  if (argv.length === 0) return helpResult(null, false);
  const hasHelpFlag = argv.includes('--help') || argv.includes('-h');
  if (argv[0] !== 'help' && !hasHelpFlag) return null;
  const json = argv.includes('--json');
  if (argv[0] !== 'help') {
    const [topic] = normalizeAgentCliCommand(argv);
    return helpResult(topic?.startsWith('-') ? null : topic, json);
  }
  const topics = argv.filter((token, index) => (
    token !== '--help' && token !== '-h' && token !== '--json' && !(index === 0 && token === 'help')
  ));
  if (topics.length > 2) return invalidHelp();
  const topic = normalizeHelpTopic(topics);
  return topic === undefined ? invalidHelp() : helpResult(topic, json);
}

export function normalizeAgentCliCommand(argv) {
  const [first, second, ...rest] = argv;
  if (!first || first.startsWith('-') || !second || second.startsWith('-')) return argv;
  const joined = `${first}/${second}`;
  return AGENT_CLI_ROUTES[joined] ? [joined, ...rest] : argv;
}

function helpResult(topic, json) {
  if (topic === 'open') return { output: json ? createOpenCommandHelp() : formatCommandHelp(createOpenCommandHelp()), status: 0 };
  if (topic && !AGENT_CLI_ROUTES[topic] && !GROUP_LABELS[topic]) {
    return { output: { error: 'unknown_help_topic', topic }, status: 2 };
  }
  const document = createHelpDocument(topic);
  return { output: json ? document : formatHelp(document), status: 0 };
}

function createHelpDocument(topic) {
  if (topic && AGENT_CLI_ROUTES[topic]) return commandDocument(topic, AGENT_CLI_ROUTES[topic]);
  const commands = Object.entries(AGENT_CLI_ROUTES)
    .filter(([name]) => !topic || name.startsWith(`${topic}/`))
    .map(([name, route]) => commandDocument(name, route));
  if (topic) return { commands, group: topic, name: 'foliole', title: GROUP_LABELS[topic], version: AGENT_CLI_CONTRACT_VERSION };
  return {
    ...createAgentCliHelp(),
    commands,
    exit_codes: EXIT_CODES,
    requirements: [
      'Commands other than help, open, and --version need the Foliole desktop app running.',
      'Run `foliole open` first to start the desktop app when it is not running.',
      'To open a foliole://node/<id> link, pass it to `foliole materials/read --id <link> --content-mode full`.',
      'To learn how Foliole itself works, such as Flow, Queue, or priority, use `foliole guide/search --query <keywords>`.',
      'Command results and errors are written as one JSON line.'
    ],
    usage: [
      'foliole open',
      'foliole <command> [options]',
      'foliole <group> <command> [options]',
      'foliole help [group] [command] [--json]',
      'foliole --version'
    ]
  };
}

function commandDocument(name, route) {
  const detail = COMMAND_DETAILS[name] ?? { examples: [], notes: [] };
  const flags = (access) => route.args[access].map((flag) => ({
    description: FLAG_DESCRIPTIONS[flag] ?? '',
    name: `--${flag}`
  }));
  return {
    access: route.writeKind ? 'write' : 'read',
    aliases: name.includes('/') ? [name.replace('/', ' ')] : [],
    arguments: route.args,
    description: route.description,
    examples: detail.examples,
    name,
    notes: detail.notes,
    options: { optional: flags('optional'), required: flags('required') },
    common_options: COMMON_OPTIONS
      .map((option) => ({ description: option.description, name: option.name })),
    usage: commandUsage(name, route.args)
  };
}

function commandUsage(name, args) {
  const flags = [
    ...args.required.map((flag) => `--${flag} <value>`),
    ...args.optional.map((flag) => `[--${flag} <value>]`)
  ];
  return `foliole ${name} ${flags.join(' ')}`.trim();
}

function formatHelp(document) {
  if (!document.commands) return formatCommandHelp(document);
  const heading = document.group ? `Foliole ${document.title}` : 'Foliole CLI';
  const lines = [heading, ''];
  if (!document.group) {
    lines.push('Read and update the local Foliole workspace.', '', 'Usage:', ...document.usage.map((item) => `  ${item}`), '');
  }
  lines.push('Commands:');
  for (const command of document.commands) {
    lines.push(`  ${command.name.padEnd(30)} ${command.description}`);
  }
  if (!document.group) {
    lines.push(
      '', ...document.requirements,
      '', 'Exit codes:', ...document.exit_codes.map((item) => `  ${item.code}  ${item.meaning}`),
      '', 'Run `foliole <command> --help` for command details.'
    );
  }
  return lines.join('\n');
}

function formatCommandHelp(command) {
  const lines = [command.description, '', 'Usage:', `  ${command.usage}`, `Access: ${command.access}`];
  appendFlags(lines, 'Required options', command.options.required);
  appendFlags(lines, 'Optional options', command.options.optional);
  appendFlags(lines, 'Common options', command.common_options);
  if (command.notes.length) lines.push('', 'Notes:', ...command.notes.map((note) => `  - ${note}`));
  if (command.examples.length) lines.push('', 'Examples:', ...command.examples.map((example) => `  ${example}`));
  return lines.join('\n');
}

function appendFlags(lines, heading, flags) {
  if (!flags.length) return;
  lines.push('', `${heading}:`);
  for (const flag of flags) lines.push(`  ${flag.name.padEnd(24)} ${flag.description}`.trimEnd());
}

function normalizeHelpTopic(topics) {
  if (topics.length === 0) return null;
  if (topics.length === 1) return topics[0];
  const joined = `${topics[0]}/${topics[1]}`;
  return AGENT_CLI_ROUTES[joined] ? joined : undefined;
}

function invalidHelp() {
  return { output: { error: 'invalid_help_arguments' }, status: 2 };
}
