import dotenv from 'dotenv';
dotenv.config();

export const config = {
  discord: {
    token: process.env.DISCORD_BOT_TOKEN,
    applicationId: process.env.DISCORD_APPLICATION_ID,
    guildId: process.env.DISCORD_GUILD_ID,
  },
  kafka: {
    brokers: [process.env.CONFLUENT_BOOTSTRAP_SERVER],
    ssl: true,
    sasl: {
      mechanism: 'plain',
      username: process.env.CONFLUENT_API_KEY,
      password: process.env.CONFLUENT_API_SECRET,
    },
  },
  google: {
    projectId: process.env.GOOGLE_CLOUD_PROJECT,
  },
  topics: {
    messages: 'discord-messages',
    memberEvents: 'discord-member-events',
    moderationActions: 'moderation-actions',
    moderationResults: 'moderation-results',
  },
};
