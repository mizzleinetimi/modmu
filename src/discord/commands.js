import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';

export const commands = [
  new SlashCommandBuilder()
    .setName('modstats')
    .setDescription('View moderation statistics')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  
  new SlashCommandBuilder()
    .setName('reputation')
    .setDescription('Check a user\'s reputation score')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('User to check')
        .setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  
  new SlashCommandBuilder()
    .setName('sensitivity')
    .setDescription('Set moderation sensitivity (0.5-1.0)')
    .addNumberOption(option =>
      option.setName('level')
        .setDescription('Confidence threshold for actions')
        .setRequired(true)
        .setMinValue(0.5)
        .setMaxValue(1.0))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  
  new SlashCommandBuilder()
    .setName('modlog')
    .setDescription('View recent moderation actions')
    .addIntegerOption(option =>
      option.setName('count')
        .setDescription('Number of entries to show')
        .setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  
  new SlashCommandBuilder()
    .setName('raidstatus')
    .setDescription('Check current raid detection status')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  
  new SlashCommandBuilder()
    .setName('aimod')
    .setDescription('AI Moderator info and controls')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  // Rules management
  new SlashCommandBuilder()
    .setName('rules')
    .setDescription('Manage server moderation rules')
    .addSubcommand(sub =>
      sub.setName('add')
        .setDescription('Add a custom moderation rule')
        .addStringOption(opt =>
          opt.setName('rule')
            .setDescription('The rule text (e.g., "No discussing competitor products")')
            .setRequired(true)))
    .addSubcommand(sub =>
      sub.setName('list')
        .setDescription('List all custom rules'))
    .addSubcommand(sub =>
      sub.setName('remove')
        .setDescription('Remove a rule by ID')
        .addStringOption(opt =>
          opt.setName('id')
            .setDescription('Rule ID to remove')
            .setRequired(true)))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('banword')
    .setDescription('Manage banned words (instant block, no AI)')
    .addSubcommand(sub =>
      sub.setName('add')
        .setDescription('Add a banned word')
        .addStringOption(opt =>
          opt.setName('word')
            .setDescription('Word to ban')
            .setRequired(true)))
    .addSubcommand(sub =>
      sub.setName('list')
        .setDescription('List all banned words'))
    .addSubcommand(sub =>
      sub.setName('remove')
        .setDescription('Remove a banned word')
        .addStringOption(opt =>
          opt.setName('word')
            .setDescription('Word to unban')
            .setRequired(true)))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('banpattern')
    .setDescription('Manage banned regex patterns')
    .addSubcommand(sub =>
      sub.setName('add')
        .setDescription('Add a banned pattern (regex)')
        .addStringOption(opt =>
          opt.setName('pattern')
            .setDescription('Regex pattern to ban')
            .setRequired(true)))
    .addSubcommand(sub =>
      sub.setName('list')
        .setDescription('List all banned patterns'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('setcontext')
    .setDescription('Set server context for AI (e.g., "This is a gaming server")')
    .addStringOption(opt =>
      opt.setName('context')
        .setDescription('Context description for the AI')
        .setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('filterstats')
    .setDescription('View pre-filter statistics and AI cost savings')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  new SlashCommandBuilder()
    .setName('reviewstats')
    .setDescription('View periodic conversation review stats')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
].map(cmd => cmd.toJSON());
