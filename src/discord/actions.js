import { getClient } from './bot.js';

export async function executeModeration(action, messageData, reason) {
  const client = getClient();
  
  try {
    const guild = await client.guilds.fetch(messageData.guildId);
    const channel = await guild.channels.fetch(messageData.channelId);
    const member = await guild.members.fetch(messageData.authorId).catch(() => null);

    switch (action) {
      case 'delete':
        const message = await channel.messages.fetch(messageData.id).catch(() => null);
        if (message) {
          await message.delete();
          console.log(`🗑️ Deleted message from ${messageData.authorName}`);
        }
        break;

      case 'warn':
        const warnMsg = await channel.send(`⚠️ <@${messageData.authorId}> Warning: ${reason}`);
        console.log(`⚠️ Warned ${messageData.authorName}: ${reason} (msg id: ${warnMsg.id})`);
        break;

      case 'timeout':
        if (member) {
          await member.timeout(5 * 60 * 1000, reason);
          await channel.send(`⏰ <@${messageData.authorId}> has been timed out for 5 minutes. Reason: ${reason}`);
          console.log(`⏰ Timed out ${messageData.authorName} for 5 minutes`);
        } else {
          console.log(`⚠️ Could not find member ${messageData.authorName} for timeout`);
        }
        break;

      case 'kick':
        if (member) {
          await member.kick(reason);
          console.log(`👢 Kicked ${messageData.authorName}: ${reason}`);
        }
        break;

      case 'ban':
        if (member) {
          await member.ban({ reason });
          console.log(`🔨 Banned ${messageData.authorName}: ${reason}`);
        }
        break;

      default:
        console.log(`No action taken for ${messageData.authorName}`);
    }

    return { success: true, action };
  } catch (error) {
    console.error(`❌ Failed to execute ${action} for ${messageData.authorName}:`, error.message);
    return { success: false, error: error.message };
  }
}
