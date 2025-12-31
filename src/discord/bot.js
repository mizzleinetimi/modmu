import { Client, GatewayIntentBits, Events, REST, Routes, EmbedBuilder } from 'discord.js';
import { config } from '../config.js';
import { sendMessage } from '../kafka/producer.js';
import { commands } from './commands.js';
import { getReputation, getStats, getModLog, getSensitivity, setSensitivity } from '../reputation.js';
import { addRule, removeRule, getRules, addBannedWord, removeBannedWord, getBannedWords, addBannedPattern, getBannedPatterns, setCustomContext, getCustomContext } from '../rules.js';
import { getFilterStats } from '../prefilter.js';
import { getBufferStats } from '../conversationReview.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
  ],
});

async function registerCommands() {
  const rest = new REST().setToken(config.discord.token);
  try {
    await rest.put(
      Routes.applicationGuildCommands(config.discord.applicationId, config.discord.guildId),
      { body: commands }
    );
    console.log('✅ Slash commands registered');
  } catch (error) {
    console.error('Failed to register commands:', error);
  }
}

export function setupDiscordBot() {
  client.once(Events.ClientReady, async (c) => {
    console.log(`✅ Discord bot ready as ${c.user.tag}`);
    await registerCommands();
  });

  // Handle slash commands
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    const { commandName } = interaction;

    if (commandName === 'modstats') {
      const stats = getStats();
      const embed = new EmbedBuilder()
        .setTitle('📊 Moderation Statistics')
        .setColor(0x5865F2)
        .addFields(
          { name: 'Messages Analyzed', value: String(stats.totalMessages), inline: true },
          { name: 'Flagged Messages', value: String(stats.totalFlagged), inline: true },
          { name: 'Flag Rate', value: `${stats.flagRate}%`, inline: true },
          { name: 'Total Warnings', value: String(stats.totalWarnings), inline: true },
          { name: 'Total Timeouts', value: String(stats.totalTimeouts), inline: true },
          { name: 'Users Tracked', value: String(stats.totalUsers), inline: true },
          { name: 'Sensitivity', value: String(getSensitivity()), inline: true },
        )
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'reputation') {
      const targetUser = interaction.options.getUser('user') || interaction.user;
      const rep = getReputation(targetUser.id);
      const embed = new EmbedBuilder()
        .setTitle(`🏆 Reputation: ${targetUser.username}`)
        .setColor(rep.score > 70 ? 0x57F287 : rep.score > 40 ? 0xFEE75C : 0xED4245)
        .addFields(
          { name: 'Score', value: `${rep.score}/100`, inline: true },
          { name: 'Warnings', value: String(rep.warnings), inline: true },
          { name: 'Timeouts', value: String(rep.timeouts), inline: true },
          { name: 'Messages Analyzed', value: String(rep.messagesAnalyzed), inline: true },
          { name: 'Flagged', value: String(rep.flaggedMessages), inline: true },
        )
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'sensitivity') {
      const level = interaction.options.getNumber('level');
      const newLevel = setSensitivity(level);
      await interaction.reply(`✅ Moderation sensitivity set to **${newLevel}** (higher = stricter)`);
    }

    if (commandName === 'modlog') {
      const count = interaction.options.getInteger('count') || 10;
      const log = getModLog(count);
      
      if (log.length === 0) {
        await interaction.reply('No moderation actions recorded yet.');
        return;
      }

      const embed = new EmbedBuilder()
        .setTitle('📜 Recent Moderation Actions')
        .setColor(0x5865F2)
        .setDescription(
          log.map(entry => 
            `**${entry.action}** - ${entry.username}\n└ ${entry.reason.substring(0, 80)}...`
          ).join('\n\n')
        )
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'raidstatus') {
      const { getRaidStatus } = await import('../raidDetector.js');
      const status = getRaidStatus();
      const embed = new EmbedBuilder()
        .setTitle('🛡️ Raid Detection Status')
        .setColor(status.isRaidLikely ? 0xED4245 : 0x57F287)
        .addFields(
          { name: 'Recent Joins (1min)', value: String(status.recentJoins), inline: true },
          { name: 'Recent Messages', value: String(status.recentMessages), inline: true },
          { name: 'Unique Users', value: String(status.uniqueUsers), inline: true },
          { name: 'Raid Score', value: `${(status.raidScore * 100).toFixed(1)}%`, inline: true },
          { name: 'Status', value: status.isRaidLikely ? '🚨 ELEVATED RISK' : '✅ Normal', inline: true },
        )
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'aimod') {
      const stats = getStats();
      const embed = new EmbedBuilder()
        .setTitle('🤖 AI Moderator')
        .setColor(0x5865F2)
        .setDescription('Real-time AI-powered moderation using Confluent Kafka & Google Gemini')
        .addFields(
          { name: '⚡ Pipeline', value: 'Discord → Kafka → Gemini AI → Action', inline: false },
          { name: '📊 Messages Processed', value: String(stats.totalMessages), inline: true },
          { name: '🎯 Current Sensitivity', value: String(getSensitivity()), inline: true },
          { name: '🔧 Commands', value: '`/modstats` `/reputation` `/sensitivity` `/modlog` `/raidstatus`', inline: false },
        )
        .setFooter({ text: 'Built for Confluent + Google Cloud Hackathon' })
        .setTimestamp();
      await interaction.reply({ embeds: [embed] });
    }

    // Rules management
    if (commandName === 'rules') {
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'add') {
        const rule = interaction.options.getString('rule');
        const id = addRule(guildId, rule);
        await interaction.reply(`✅ Rule added with ID: \`${id}\`\n> ${rule}`);
      }

      if (sub === 'list') {
        const rules = getRules(guildId);
        if (rules.length === 0) {
          await interaction.reply('No custom rules configured. Use `/rules add` to add one.');
          return;
        }
        const embed = new EmbedBuilder()
          .setTitle('📋 Server Moderation Rules')
          .setColor(0x5865F2)
          .setDescription(rules.map(r => `\`${r.id}\` - ${r.text}`).join('\n'))
          .setFooter({ text: 'These rules are enforced by AI' });
        await interaction.reply({ embeds: [embed] });
      }

      if (sub === 'remove') {
        const id = interaction.options.getString('id');
        const removed = removeRule(guildId, id);
        await interaction.reply(removed ? `✅ Rule \`${id}\` removed.` : `❌ Rule \`${id}\` not found.`);
      }
    }

    // Banned words
    if (commandName === 'banword') {
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'add') {
        const word = interaction.options.getString('word');
        const added = addBannedWord(guildId, word);
        await interaction.reply(added ? `✅ Banned word added: \`${word}\`` : `⚠️ Word already banned.`);
      }

      if (sub === 'list') {
        const words = getBannedWords(guildId);
        if (words.length === 0) {
          await interaction.reply('No banned words configured.');
          return;
        }
        await interaction.reply(`**Banned Words (${words.length}):**\n\`\`\`${words.join(', ')}\`\`\``);
      }

      if (sub === 'remove') {
        const word = interaction.options.getString('word');
        const removed = removeBannedWord(guildId, word);
        await interaction.reply(removed ? `✅ Unbanned: \`${word}\`` : `❌ Word not found.`);
      }
    }

    // Banned patterns
    if (commandName === 'banpattern') {
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'add') {
        const pattern = interaction.options.getString('pattern');
        const result = addBannedPattern(guildId, pattern);
        await interaction.reply(result.success ? `✅ Pattern added: \`${pattern}\`` : `❌ ${result.error}`);
      }

      if (sub === 'list') {
        const patterns = getBannedPatterns(guildId);
        if (patterns.length === 0) {
          await interaction.reply('No banned patterns configured.');
          return;
        }
        await interaction.reply(`**Banned Patterns (${patterns.length}):**\n\`\`\`${patterns.join('\n')}\`\`\``);
      }
    }

    // Set context
    if (commandName === 'setcontext') {
      const context = interaction.options.getString('context');
      setCustomContext(interaction.guildId, context);
      await interaction.reply(`✅ Server context updated:\n> ${context}\n\nThe AI will now consider this when moderating.`);
    }

    // Filter stats
    if (commandName === 'filterstats') {
      const fstats = getFilterStats();
      const embed = new EmbedBuilder()
        .setTitle('💰 Pre-Filter Statistics')
        .setColor(0x57F287)
        .addFields(
          { name: 'Total Processed', value: String(fstats.totalProcessed), inline: true },
          { name: 'Tier 1 Blocked', value: String(fstats.tier1Blocked), inline: true },
          { name: 'Tier 2 → AI', value: String(fstats.tier2Escalated), inline: true },
          { name: 'Tier 1 Passed', value: String(fstats.tier3Passed), inline: true },
          { name: 'AI Calls Avoided', value: String(fstats.aiCallsAvoided), inline: true },
          { name: '💵 Cost Savings', value: fstats.savingsPercent, inline: true },
        )
        .setFooter({ text: 'Tier 1 = instant local filter, Tier 2 = heuristics, Tier 3 = AI' });
      await interaction.reply({ embeds: [embed] });
    }

    // Review stats
    if (commandName === 'reviewstats') {
      const bstats = getBufferStats();
      const embed = new EmbedBuilder()
        .setTitle('🔄 Periodic Review Statistics')
        .setColor(bstats.raidMode ? 0xED4245 : 0x5865F2)
        .setDescription(bstats.raidMode 
          ? '🚨 **RAID MODE ACTIVE** - Reviewing every 30 seconds'
          : 'Normal mode: Reviews every 3 min OR 75 messages')
        .addFields(
          { name: 'Channels Tracked', value: String(bstats.channelsTracked), inline: true },
          { name: 'Active Channels', value: String(bstats.activeChannels), inline: true },
          { name: 'Messages Buffered', value: String(bstats.totalMessages), inline: true },
        );
      
      if (bstats.channels.length > 0) {
        const channelList = bstats.channels
          .filter(c => c.isActive)
          .slice(0, 5)
          .map(c => `#${c.name}: ${c.messageCount} msgs (${c.messagesSinceReview} since review)`)
          .join('\n');
        embed.addFields({ name: 'Active Channels', value: channelList || 'None', inline: false });
      }
      
      embed.setFooter({ text: 'Active = 10+ msgs in last 10 min' });
      await interaction.reply({ embeds: [embed] });
    }
  });

  // Stream messages to Kafka
  client.on(Events.MessageCreate, async (message) => {
    // Ignore bot messages
    if (message.author.bot) return;

    const messageData = {
      id: message.id,
      content: message.content,
      authorId: message.author.id,
      authorName: message.author.username,
      channelId: message.channel.id,
      channelName: message.channel.name,
      guildId: message.guild?.id,
      timestamp: message.createdTimestamp,
      attachments: message.attachments.map(a => a.url),
      mentions: message.mentions.users.map(u => u.id),
    };

    try {
      await sendMessage(config.topics.messages, messageData);
      console.log(`📤 Message streamed: ${message.author.username}: ${message.content.substring(0, 50)}...`);
    } catch (error) {
      console.error('Failed to stream message:', error.message);
    }
  });

  // Stream member events
  client.on(Events.GuildMemberAdd, async (member) => {
    const { recordJoin } = await import('../raidDetector.js');
    
    const eventData = {
      type: 'member_join',
      userId: member.id,
      username: member.user.username,
      guildId: member.guild.id,
      timestamp: Date.now(),
      accountCreated: member.user.createdTimestamp,
    };

    await sendMessage(config.topics.memberEvents, eventData);
    console.log(`📤 Member joined: ${member.user.username}`);
    
    // Check for raid
    const raidCheck = recordJoin(member.id);
    if (raidCheck.isRaid) {
      console.log(`🚨 ${raidCheck.message}`);
      // Alert moderators
      const modChannel = member.guild.channels.cache.find(c => c.name === 'mod-log' || c.name === 'moderators');
      if (modChannel) {
        modChannel.send(`🚨 **RAID ALERT**: ${raidCheck.joinCount} members joined in the last minute!`);
      }
    }
  });

  return client;
}

export async function connectBot() {
  await client.login(config.discord.token);
}

export function getClient() {
  return client;
}
