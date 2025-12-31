# Architecture Documentation

## System Overview

Discord AI Moderator is a real-time content moderation system that combines stream processing with AI to provide context-aware moderation at scale.

## Components

### 1. Discord Bot (Producer)

**Technology:** Node.js + discord.js

**Responsibilities:**
- Capture all server events (messages, joins, reactions)
- Serialize events to Kafka topics
- Execute moderation actions (warn, delete, timeout, kick, ban)
- Handle slash commands

**Events Captured:**
- `MessageCreate` → `discord-messages` topic
- `GuildMemberAdd` → `discord-member-events` topic
- `InteractionCreate` → Command handling

### 2. Confluent Cloud (Kafka)

**Topics:**

| Topic | Schema | Retention |
|-------|--------|-----------|
| `discord-messages` | Message JSON | 7 days |
| `discord-member-events` | Event JSON | 7 days |
| `moderation-actions` | Action JSON | 7 days |
| `moderation-results` | Result JSON | 30 days |

**Message Schema:**
```json
{
  "id": "string",
  "content": "string",
  "authorId": "string",
  "authorName": "string",
  "channelId": "string",
  "channelName": "string",
  "guildId": "string",
  "timestamp": "number",
  "attachments": ["string"],
  "mentions": ["string"]
}
```

### 3. Flink SQL (Stream Processing)

**Jobs:**

1. **User Message Rate** - Detects spam by counting messages per user per minute
2. **Channel Activity** - Monitors message volume per channel
3. **Raid Detection** - Alerts on join spikes
4. **New Account Detection** - Flags accounts < 7 days old joining

**Output Topics:**
- `user-message-rates`
- `channel-activity`
- `raid-alerts`
- `new-account-alerts`

### 4. Stream Processor (Consumer)

**Technology:** Node.js + KafkaJS

**Processing Pipeline:**

```
┌─────────────────────────────────────────────────────────────┐
│                    MESSAGE ARRIVES                          │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  TIER 1: Banned Words/Patterns                              │
│  ─────────────────────────────                              │
│  • Check against server's banned word list                  │
│  • Check against regex patterns                             │
│  • Cost: FREE                                               │
│  • Latency: <1ms                                            │
│  • If match → DELETE immediately                            │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  TIER 2: Heuristic Scoring                                  │
│  ─────────────────────────                                  │
│  • Excessive caps (+0.3)                                    │
│  • Slur patterns (+0.9)                                     │
│  • Threats (+0.9)                                           │
│  • Links (+0.2)                                             │
│  • Mass mentions (+0.4)                                     │
│  • @everyone (+0.3)                                         │
│  • Cost: FREE                                               │
│  • Latency: <5ms                                            │
│  • If score > 0.6 → Escalate to AI                          │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  TIER 3: AI Analysis (Gemini)                               │
│  ────────────────────────────                               │
│  • Full context analysis                                    │
│  • Server rules injected into prompt                        │
│  • Server context considered                                │
│  • Cost: ~$0.075/1M tokens                                  │
│  • Latency: 200-500ms                                       │
│  • Returns: action, reason, confidence, categories          │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  ACTION EXECUTION                                           │
│  ────────────────                                           │
│  • Check confidence >= sensitivity threshold                │
│  • Escalate action based on user reputation                 │
│  • Execute: warn, delete, timeout, kick, ban                │
│  • Log to moderation-results topic                          │
│  • Update user reputation                                   │
└─────────────────────────────────────────────────────────────┘
```

### 5. Periodic Review System

**Trigger Conditions:**
- Every 3 minutes, OR
- Every 75 messages per channel
- (Whichever comes first)

**Raid Mode:**
- Triggered by 10+ joins/minute or AI detection
- Reviews every 30 seconds
- Auto-enables slowmode
- Auto-deactivates after 10 minutes

**Review Prompt:**
- Analyzes last 10 minutes of conversation
- Looks for harassment patterns, escalation, coordinated attacks
- Can detect dogwhistles and subtle discrimination

### 6. Google Vertex AI (Gemini)

**Model:** gemini-2.0-flash-001

**Prompt Engineering:**
- Context-aware instructions
- Server-specific rules injected
- Server context (e.g., "gaming server") considered
- Action guidelines with severity mapping

**Response Format:**
```json
{
  "shouldModerate": true,
  "action": "warn",
  "reason": "Directed insult at another user",
  "confidence": 0.85,
  "categories": ["toxicity"]
}
```

### 7. Web Dashboard

**Technology:** Express + Tailwind CSS

**Features:**
- Real-time statistics (auto-refresh)
- Rule management (CRUD)
- Banned word management
- Sensitivity adjustment
- Server context configuration
- Live moderation log

**API Endpoints:**
- `GET /api/stats` - All statistics
- `GET /api/modlog` - Moderation log
- `GET /api/rules` - Server rules
- `POST /api/rules` - Add rule
- `DELETE /api/rules/:id` - Remove rule
- `POST /api/sensitivity` - Update sensitivity
- `GET /api/bot` - Bot info

## Data Flow Diagram

```
┌──────────┐     ┌─────────────┐     ┌──────────────┐     ┌─────────────┐
│ Discord  │────▶│ Kafka Topic │────▶│  Processor   │────▶│   Action    │
│  User    │     │  (messages) │     │  (Node.js)   │     │  Executor   │
└──────────┘     └─────────────┘     └──────────────┘     └─────────────┘
                        │                   │                    │
                        │                   │                    │
                        ▼                   ▼                    ▼
                 ┌─────────────┐     ┌──────────────┐     ┌─────────────┐
                 │  Flink SQL  │     │  Gemini AI   │     │  Discord    │
                 │ Aggregation │     │  (Vertex)    │     │   Server    │
                 └─────────────┘     └──────────────┘     └─────────────┘
                        │                   │
                        ▼                   ▼
                 ┌─────────────┐     ┌──────────────┐
                 │ Alert Topic │     │ Results Topic│
                 └─────────────┘     └──────────────┘
```

## Security Considerations

1. **Credentials** - All secrets in `.env`, never committed
2. **API Keys** - Confluent and GCP keys scoped to minimum permissions
3. **Bot Token** - Discord token kept secure, can be rotated
4. **Dashboard** - Currently localhost only; add auth for production

## Scaling Considerations

1. **Kafka Partitions** - 6 partitions for messages allows 6 parallel consumers
2. **Consumer Groups** - Can add more processors to the same group
3. **Flink** - Managed by Confluent, auto-scales
4. **AI Rate Limits** - Tiered system reduces load; can add request queuing

## Monitoring

1. **Console Logs** - All actions logged with emojis for quick scanning
2. **Dashboard Stats** - Real-time metrics
3. **Kafka Lag** - Monitor consumer lag in Confluent Cloud
4. **Flink Metrics** - Available in Confluent Cloud console
