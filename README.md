# 🛡️ Discord AI Moderator

> Real-time AI-powered Discord moderation using **Confluent Cloud** (Kafka + Flink) and **Google Cloud Vertex AI** (Gemini)

Built for the **Confluent + Google Cloud Hackathon** - Unleashing AI on Data in Motion

[![Confluent](https://img.shields.io/badge/Confluent-Cloud-blue)](https://confluent.io)
[![Google Cloud](https://img.shields.io/badge/Google-Cloud-red)](https://cloud.google.com)
[![Vertex AI](https://img.shields.io/badge/Vertex-AI-yellow)](https://cloud.google.com/vertex-ai)

---

## 🎯 The Problem

Discord servers face constant moderation challenges:
- **Toxic content** slips through keyword filters
- **Coordinated raids** overwhelm human moderators  
- **Context matters** - "you're killing it!" vs "I'll kill you" mean very different things
- **Scale** - Large servers generate thousands of messages per hour

Traditional moderation is either too slow (human review) or too dumb (keyword matching).

## 💡 The Solution

An AI moderator that understands **context**, processes messages in **real-time**, and learns your server's **culture**.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         DISCORD AI MODERATOR                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   Discord          Confluent Cloud              Google Cloud                │
│   ┌──────┐        ┌──────────────┐            ┌─────────────┐              │
│   │      │        │              │            │             │              │
│   │ Bot  │───────▶│    Kafka     │───────────▶│  Gemini AI  │              │
│   │      │        │   Topics     │            │  (Vertex)   │              │
│   └──────┘        └──────┬───────┘            └──────┬──────┘              │
│       ▲                  │                          │                      │
│       │                  ▼                          │                      │
│       │           ┌──────────────┐                  │                      │
│       │           │  Flink SQL   │                  │                      │
│       │           │  Aggregation │                  │                      │
│       │           └──────────────┘                  │                      │
│       │                                             │                      │
│       └─────────────────────────────────────────────┘                      │
│                     Moderation Actions                                      │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## ⚡ Key Features

### 🧠 Context-Aware AI Moderation
- Gemini 2.0 Flash analyzes messages with full context
- Understands sarcasm, gaming culture, and server norms
- Custom rules injected into AI prompts per-server

### 🚀 4-Tier Processing Pipeline
```
Message → Tier 1 (Banned Words) → Tier 2 (Heuristics) → Tier 3 (AI) → Tier 4 (Periodic Review)
            FREE, instant           FREE, instant        Smart         Catches patterns
```

### 📊 Real-Time Stream Processing
- All messages flow through Confluent Kafka
- Flink SQL for windowed aggregations (raid detection, spam scoring)
- Sub-second latency from message to action

### 🛡️ Intelligent Raid Detection
- Sliding window analysis for join spikes
- Auto-enables slowmode during attacks
- AI reviews conversations every 30s in raid mode

### 🏆 User Reputation System
- Dynamic trust scores (0-100)
- Action escalation based on history
- Reputation recovery for good behavior

### 🎛️ Web Dashboard
- Real-time statistics
- Rule management
- Sensitivity controls
- Live moderation log

## 🏗️ Architecture Deep Dive

### Data Flow

```
1. USER SENDS MESSAGE
   └─▶ Discord Bot captures event
   
2. KAFKA PRODUCER
   └─▶ Message serialized to `discord-messages` topic
   
3. FLINK SQL (Real-time Aggregation)
   └─▶ Windowed counts for raid/spam detection
   └─▶ Results to `moderation-metrics` topic
   
4. STREAM PROCESSOR
   └─▶ Tier 1: Check banned words (instant block)
   └─▶ Tier 2: Heuristic scoring (escalate if suspicious)
   └─▶ Tier 3: Gemini AI analysis (context-aware decision)
   
5. ACTION EXECUTION
   └─▶ Warn, delete, timeout, kick, or ban
   └─▶ Results to `moderation-results` topic
   
6. PERIODIC REVIEW (every 3 min)
   └─▶ AI reviews conversation history
   └─▶ Catches harassment patterns missed by instant filters
```

### Kafka Topics

| Topic | Purpose | Partitions |
|-------|---------|------------|
| `discord-messages` | All Discord messages | 6 |
| `discord-member-events` | Join/leave events | 3 |
| `moderation-actions` | Pending actions | 3 |
| `moderation-results` | AI analysis results | 3 |

### Flink SQL Jobs

```sql
-- Real-time message rate per user (spam detection)
CREATE TABLE user_message_rates AS
SELECT 
  authorId,
  COUNT(*) as message_count,
  TUMBLE_END(event_time, INTERVAL '1' MINUTE) as window_end
FROM discord_messages
GROUP BY authorId, TUMBLE(event_time, INTERVAL '1' MINUTE);

-- Raid detection (join spike)
CREATE TABLE join_alerts AS
SELECT 
  guildId,
  COUNT(*) as join_count,
  CASE WHEN COUNT(*) > 10 THEN 'RAID_ALERT' ELSE 'NORMAL' END as status
FROM member_events
WHERE event_type = 'JOIN'
GROUP BY guildId, TUMBLE(event_time, INTERVAL '1' MINUTE);
```

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- Confluent Cloud account (use code `CONFLUENTDEV1` for free trial)
- Google Cloud project with Vertex AI enabled

### Installation

```bash
# Clone the repo
git clone https://github.com/yourusername/discord-ai-moderator
cd discord-ai-moderator

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your credentials

# Start the bot
npm start
```

### Environment Variables

```env
# Discord
DISCORD_BOT_TOKEN=your_bot_token
DISCORD_APPLICATION_ID=your_app_id
DISCORD_GUILD_ID=your_server_id

# Confluent Cloud
CONFLUENT_BOOTSTRAP_SERVER=pkc-xxxxx.region.cloud:9092
CONFLUENT_API_KEY=your_api_key
CONFLUENT_API_SECRET=your_api_secret

# Google Cloud
GOOGLE_CLOUD_PROJECT=your_project_id
GOOGLE_APPLICATION_CREDENTIALS=./google-credentials.json
```

## 📱 Dashboard

Access the web dashboard at `http://localhost:3000`

![Dashboard Preview](docs/dashboard-preview.png)

Features:
- 📊 Real-time statistics
- ⚙️ Sensitivity adjustment
- 📝 Server context configuration
- 🚫 Banned word management
- 📋 Custom rule editor
- 📜 Live moderation log

## 🎮 Discord Commands

| Command | Description |
|---------|-------------|
| `/aimod` | Bot info and status |
| `/modstats` | View moderation statistics |
| `/reputation [@user]` | Check user reputation |
| `/sensitivity <0.5-1.0>` | Adjust AI sensitivity |
| `/modlog [count]` | View recent actions |
| `/raidstatus` | Check raid detection status |
| `/rules add/list/remove` | Manage custom rules |
| `/banword add/list/remove` | Manage banned words |
| `/setcontext <text>` | Set server context for AI |
| `/filterstats` | View cost savings stats |
| `/reviewstats` | View periodic review stats |

## 💰 Cost Optimization

The tiered system dramatically reduces AI API costs:

| Tier | Cost | Handles |
|------|------|---------|
| Tier 1 (Banned Words) | FREE | ~5% of messages |
| Tier 2 (Heuristics) | FREE | ~85% of messages |
| Tier 3 (AI) | ~$0.075/1M tokens | ~10% of messages |
| Tier 4 (Periodic) | Batched | Conversation review |

**Result: 80-90% reduction in AI API costs** compared to analyzing every message.

## 🏆 Why This Wins

1. **True Real-Time** - Kafka streaming enables sub-second moderation
2. **AI + Context** - Gemini understands nuance, not just keywords
3. **Full Confluent Stack** - Kafka + Flink SQL for stream processing
4. **Cost Efficient** - Tiered system minimizes API costs
5. **Production Ready** - Dashboard, logging, raid protection
6. **Novel Application** - Most mod bots are rule-based; this learns and adapts

## 🛠️ Tech Stack

| Component | Technology |
|-----------|------------|
| Bot Runtime | Node.js + discord.js |
| Message Queue | Confluent Cloud (Apache Kafka) |
| Stream Processing | Confluent Flink SQL |
| AI/ML | Google Vertex AI (Gemini 2.0 Flash) |
| Dashboard | Express + Tailwind CSS |
| Cloud | Google Cloud Platform |

## 📄 License

MIT License - See [LICENSE](LICENSE) for details.

## 🙏 Acknowledgments

- Confluent for the amazing streaming platform
- Google Cloud for Vertex AI and Gemini
- The Discord.js community

---

**Built with ❤️ for the Confluent + Google Cloud Hackathon**
