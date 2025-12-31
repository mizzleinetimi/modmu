import { Kafka } from 'kafkajs';
import { config } from '../config.js';
import { triggerRaidMode } from '../conversationReview.js';

const kafka = new Kafka({
  clientId: 'flink-alert-consumer',
  brokers: config.kafka.brokers,
  ssl: true,
  sasl: config.kafka.sasl,
  connectionTimeout: 10000,
  requestTimeout: 30000,
});

const consumer = kafka.consumer({ groupId: 'flink-alerts-group' });

// Topics produced by Flink SQL jobs
const FLINK_TOPICS = [
  'raid-alerts',
  'user-message-rates',
  'new-account-alerts',
];

export async function startFlinkConsumer() {
  try {
    await consumer.connect();
    console.log('✅ Flink alert consumer connected');

    // Subscribe to Flink output topics (if they exist)
    for (const topic of FLINK_TOPICS) {
      try {
        await consumer.subscribe({ topic, fromBeginning: false });
        console.log(`   📡 Subscribed to ${topic}`);
      } catch (e) {
        // Topic might not exist yet
        console.log(`   ⚠️ Topic ${topic} not available (create Flink jobs first)`);
      }
    }

    await consumer.run({
      eachMessage: async ({ topic, message }) => {
        const data = JSON.parse(message.value.toString());
        
        switch (topic) {
          case 'raid-alerts':
            handleRaidAlert(data);
            break;
          case 'user-message-rates':
            handleSpamAlert(data);
            break;
          case 'new-account-alerts':
            handleNewAccountAlert(data);
            break;
        }
      },
    });
  } catch (error) {
    // Flink topics might not exist - that's okay
    console.log('ℹ️ Flink consumer not started (topics may not exist yet)');
  }
}

function handleRaidAlert(data) {
  console.log(`\n🚨 [Flink] Raid Alert: ${data.threat_level}`);
  console.log(`   Guild: ${data.guildId}, Joins: ${data.join_count}`);
  
  if (data.threat_level === 'RAID_DETECTED') {
    triggerRaidMode(`Flink detected ${data.join_count} joins in 1 minute`);
  }
}

function handleSpamAlert(data) {
  console.log(`\n⚠️ [Flink] Spam Alert: ${data.authorName}`);
  console.log(`   Messages in 1 min: ${data.message_count}`);
  // Could auto-timeout user here
}

function handleNewAccountAlert(data) {
  console.log(`\n👶 [Flink] New Account Joined: ${data.username}`);
  console.log(`   Account age: ${data.account_age_days.toFixed(1)} days`);
  // Could flag for extra scrutiny
}

export async function stopFlinkConsumer() {
  await consumer.disconnect();
}
