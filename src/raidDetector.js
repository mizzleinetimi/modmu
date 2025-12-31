// Real-time raid detection using sliding windows
import { triggerRaidMode } from './conversationReview.js';

const joinWindow = [];
const messageWindow = [];
const WINDOW_SIZE_MS = 60000; // 1 minute window

// Thresholds
const JOIN_RAID_THRESHOLD = 10; // 10 joins in 1 minute
const MESSAGE_FLOOD_THRESHOLD = 20; // 20 messages from same user in 1 minute
const DUPLICATE_THRESHOLD = 5; // 5 identical messages

export function recordJoin(userId, timestamp = Date.now()) {
  cleanWindow(joinWindow);
  joinWindow.push({ userId, timestamp });
  
  return checkJoinRaid();
}

export function recordMessage(userId, content, timestamp = Date.now()) {
  cleanWindow(messageWindow);
  messageWindow.push({ userId, content, timestamp });
  
  return {
    isFlood: checkMessageFlood(userId),
    isDuplicateSpam: checkDuplicateSpam(content),
    raidScore: calculateRaidScore(),
  };
}

function cleanWindow(window) {
  const cutoff = Date.now() - WINDOW_SIZE_MS;
  while (window.length > 0 && window[0].timestamp < cutoff) {
    window.shift();
  }
}

function checkJoinRaid() {
  if (joinWindow.length >= JOIN_RAID_THRESHOLD) {
    triggerRaidMode(`${joinWindow.length} joins in the last minute`);
    return {
      isRaid: true,
      joinCount: joinWindow.length,
      message: `🚨 RAID DETECTED: ${joinWindow.length} joins in the last minute!`,
    };
  }
  return { isRaid: false, joinCount: joinWindow.length };
}

function checkMessageFlood(userId) {
  const userMessages = messageWindow.filter(m => m.userId === userId);
  return userMessages.length >= MESSAGE_FLOOD_THRESHOLD;
}

function checkDuplicateSpam(content) {
  const duplicates = messageWindow.filter(m => m.content === content);
  return duplicates.length >= DUPLICATE_THRESHOLD;
}

function calculateRaidScore() {
  // Higher score = more likely raid activity
  const joinRate = joinWindow.length / JOIN_RAID_THRESHOLD;
  const uniqueUsers = new Set(messageWindow.map(m => m.userId)).size;
  const messageRate = messageWindow.length / 100;
  
  return Math.min(1, (joinRate * 0.5) + (messageRate * 0.3) + (uniqueUsers > 20 ? 0.2 : 0));
}

export function getRaidStatus() {
  cleanWindow(joinWindow);
  cleanWindow(messageWindow);
  
  return {
    recentJoins: joinWindow.length,
    recentMessages: messageWindow.length,
    uniqueUsers: new Set(messageWindow.map(m => m.userId)).size,
    raidScore: calculateRaidScore(),
    isRaidLikely: calculateRaidScore() > 0.7,
  };
}
