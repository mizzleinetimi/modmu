import { Kafka } from 'kafkajs';
import { config } from '../config.js';

const kafka = new Kafka({
  clientId: 'discord-moderator',
  brokers: config.kafka.brokers,
  ssl: true,
  sasl: config.kafka.sasl,
  connectionTimeout: 10000,
  requestTimeout: 30000,
  retry: {
    initialRetryTime: 300,
    retries: 10,
  },
});

const producer = kafka.producer();
let isConnected = false;

export async function connectProducer() {
  if (!isConnected) {
    await producer.connect();
    isConnected = true;
    console.log('✅ Kafka producer connected');
  }
}

export async function sendMessage(topic, message) {
  await producer.send({
    topic,
    messages: [
      {
        key: message.id || String(Date.now()),
        value: JSON.stringify(message),
        timestamp: String(Date.now()),
      },
    ],
  });
}

export async function disconnectProducer() {
  await producer.disconnect();
  isConnected = false;
}
