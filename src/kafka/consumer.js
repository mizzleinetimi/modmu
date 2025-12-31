import { Kafka } from 'kafkajs';
import { config } from '../config.js';

const kafka = new Kafka({
  clientId: 'discord-moderator',
  brokers: config.kafka.brokers,
  ssl: true,
  sasl: config.kafka.sasl,
});

const consumer = kafka.consumer({ groupId: 'moderation-processor' });

export async function connectConsumer() {
  await consumer.connect();
  console.log('✅ Kafka consumer connected');
}

export async function subscribeToTopic(topic, handler) {
  await consumer.subscribe({ topic, fromBeginning: false });
  
  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
      const value = JSON.parse(message.value.toString());
      await handler(value, topic, partition);
    },
  });
}

export async function disconnectConsumer() {
  await consumer.disconnect();
}
