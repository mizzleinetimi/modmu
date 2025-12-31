import { Kafka } from 'kafkajs';
import { config } from './config.js';
import { analyzeMessage } from './ai/moderator.js';
import { sendMessage } from './kafka/producer.js';
import { executeModeration } from './discord/actions.js';
import { updateReputation, logModeration, getSensitivity, escalateAction } from './reputation.js';
import { preFilterMessage, recordFilterResult, getFilterStats } from './prefilter.js';
import { bufferMessage, startPeriodicReview } from './conversationReview.js';

const kafka = new Kafka({
  clientId: 'moderation-processor',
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

const consumer = kafka.consumer({ groupId: 'ai-moderation-group' });

export async function startProcessor() {
  await consumer.connect();
  console.log('✅ Moderation processor connected');

  // Start periodic conversation review
  startPeriodicReview();

  await consumer.subscribe({ topic: config.topics.messages, fromBeginning: false });

  await consumer.run({
    eachMessage: async ({ message }) => {
      const messageData = JSON.parse(message.value.toString());
      
      // Always buffer for periodic review
      bufferMessage(messageData);
      
      // TIER 1 & 2: Pre-filter (free, instant)
      const preFilter = preFilterMessage(messageData.content, messageData.guildId);
      
      // Tier 1: Instant block (banned word/pattern)
      if (preFilter.shouldBlock) {
        console.log(`🚫 [Tier 1] Blocked: ${messageData.authorName} - ${preFilter.reason}`);
        recordFilterResult(1, true);
        
        await executeModeration('delete', messageData, preFilter.reason);
        logModeration({
          action: 'delete',
          userId: messageData.authorId,
          username: messageData.authorName,
          reason: preFilter.reason,
          confidence: 1.0,
          categories: ['rule_violation'],
          messageContent: messageData.content.substring(0, 100),
          tier: 1,
        });
        updateReputation(messageData.authorId, 'delete', { shouldModerate: true });
        return;
      }
      
      // Tier 2: Escalate to AI only if heuristics flagged it
      if (!preFilter.shouldEscalateToAI) {
        // Clean message, no AI needed
        console.log(`✅ [Tier 1] Clean: ${messageData.authorName}: ${messageData.content.substring(0, 40)}...`);
        recordFilterResult(1, false);
        updateReputation(messageData.authorId, 'none', { shouldModerate: false });
        return;
      }
      
      // TIER 3: AI Analysis (only for flagged messages)
      console.log(`🔍 [Tier 3] AI analyzing: ${messageData.authorName}: ${messageData.content.substring(0, 50)}...`);
      recordFilterResult(2, false);

      const analysis = await analyzeMessage(messageData);
      
      console.log(`📊 AI result:`, analysis);

      // Record the moderation decision
      const moderationResult = {
        messageId: messageData.id,
        messageData,
        analysis,
        preFilterReason: preFilter.reason,
        processedAt: Date.now(),
      };

      await sendMessage(config.topics.moderationResults, moderationResult);

      // Execute moderation if needed
      if (analysis.shouldModerate && analysis.confidence >= getSensitivity()) {
        const finalAction = escalateAction(analysis.action, messageData.authorId);
        
        console.log(`⚡ Taking action: ${finalAction} - ${analysis.reason}`);
        await executeModeration(finalAction, messageData, analysis.reason);
        
        logModeration({
          action: finalAction,
          userId: messageData.authorId,
          username: messageData.authorName,
          reason: analysis.reason,
          confidence: analysis.confidence,
          categories: analysis.categories,
          messageContent: messageData.content.substring(0, 100),
          tier: 3,
        });
        
        updateReputation(messageData.authorId, finalAction, analysis);
      } else {
        updateReputation(messageData.authorId, 'none', analysis);
      }
    },
  });
}
