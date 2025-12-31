import { setupDiscordBot, connectBot } from './discord/bot.js';
import { connectProducer } from './kafka/producer.js';
import { startProcessor } from './processor.js';
import { startDashboard } from './dashboard/server.js';
import { startFlinkConsumer } from './kafka/flinkConsumer.js';

async function main() {
  console.log('🚀 Starting Discord AI Moderator...\n');

  try {
    // Connect to Kafka
    await connectProducer();

    // Setup and connect Discord bot
    setupDiscordBot();
    await connectBot();

    // Start the moderation processor (consumes messages, runs AI, takes action)
    await startProcessor();

    // Start Flink alert consumer (optional - requires Flink jobs)
    await startFlinkConsumer();

    // Start web dashboard
    startDashboard(3000);

    console.log('\n✅ All systems operational! Monitoring Discord...\n');
  } catch (error) {
    console.error('❌ Startup failed:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n👋 Shutting down...');
  process.exit(0);
});

main();
