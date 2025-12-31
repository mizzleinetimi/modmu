import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { getStats, getModLog, getSensitivity, setSensitivity } from '../reputation.js';
import { getFilterStats } from '../prefilter.js';
import { getBufferStats, getRaidModeStatus, deactivateRaidMode } from '../conversationReview.js';
import { getRules, addRule, removeRule, getBannedWords, addBannedWord, removeBannedWord, getBannedPatterns, addBannedPattern, getCustomContext, setCustomContext } from '../rules.js';
import { getClient } from '../discord/bot.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// Get guild ID from connected bot
function getGuildId() {
  const client = getClient();
  const guild = client.guilds.cache.first();
  return guild?.id;
}

// API Routes

// Stats overview
app.get('/api/stats', (req, res) => {
  const guildId = getGuildId();
  res.json({
    moderation: getStats(),
    filter: getFilterStats(),
    review: getBufferStats(),
    raidMode: getRaidModeStatus(),
    sensitivity: getSensitivity(),
    guildId,
  });
});

// Moderation log
app.get('/api/modlog', (req, res) => {
  const count = parseInt(req.query.count) || 50;
  res.json(getModLog(count));
});

// Rules management
app.get('/api/rules', (req, res) => {
  const guildId = getGuildId();
  res.json({
    rules: getRules(guildId),
    bannedWords: getBannedWords(guildId),
    bannedPatterns: getBannedPatterns(guildId),
    context: getCustomContext(guildId),
  });
});

app.post('/api/rules', (req, res) => {
  const guildId = getGuildId();
  const { rule } = req.body;
  const id = addRule(guildId, rule);
  res.json({ success: true, id });
});

app.delete('/api/rules/:id', (req, res) => {
  const guildId = getGuildId();
  const removed = removeRule(guildId, req.params.id);
  res.json({ success: removed });
});

// Banned words
app.post('/api/bannedwords', (req, res) => {
  const guildId = getGuildId();
  const { word } = req.body;
  const added = addBannedWord(guildId, word);
  res.json({ success: added });
});

app.delete('/api/bannedwords/:word', (req, res) => {
  const guildId = getGuildId();
  const removed = removeBannedWord(guildId, req.params.word);
  res.json({ success: removed });
});

// Banned patterns
app.post('/api/bannedpatterns', (req, res) => {
  const guildId = getGuildId();
  const { pattern } = req.body;
  const result = addBannedPattern(guildId, pattern);
  res.json(result);
});

// Context
app.post('/api/context', (req, res) => {
  const guildId = getGuildId();
  const { context } = req.body;
  setCustomContext(guildId, context);
  res.json({ success: true });
});

// Sensitivity
app.post('/api/sensitivity', (req, res) => {
  const { level } = req.body;
  const newLevel = setSensitivity(level);
  res.json({ success: true, level: newLevel });
});

// Raid mode control
app.post('/api/raidmode/deactivate', async (req, res) => {
  await deactivateRaidMode();
  res.json({ success: true });
});

// Bot info
app.get('/api/bot', (req, res) => {
  const client = getClient();
  const guild = client.guilds.cache.first();
  
  res.json({
    botName: client.user?.username,
    botAvatar: client.user?.displayAvatarURL(),
    guildName: guild?.name,
    guildIcon: guild?.iconURL(),
    memberCount: guild?.memberCount,
    channelCount: guild?.channels.cache.size,
    uptime: client.uptime,
  });
});

// Serve dashboard
app.get('/', (req, res) => {
  res.sendFile(join(__dirname, 'public', 'index.html'));
});

export function startDashboard(port = 3000) {
  app.listen(port, () => {
    console.log(`📊 Dashboard running at http://localhost:${port}`);
  });
}
