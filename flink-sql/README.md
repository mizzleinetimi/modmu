# Flink SQL Jobs for Discord AI Moderator

These Flink SQL jobs run on Confluent Cloud to provide real-time stream processing and aggregations.

## Setup in Confluent Cloud

1. Go to your Confluent Cloud environment
2. Navigate to **Flink** → **SQL Workspace**
3. Run each SQL statement below

## Jobs

### 1. Create Source Table (Discord Messages)

```sql
CREATE TABLE discord_messages (
  id STRING,
  content STRING,
  authorId STRING,
  authorName STRING,
  channelId STRING,
  channelName STRING,
  guildId STRING,
  `timestamp` BIGINT,
  event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
  WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
  'connector' = 'kafka',
  'topic' = 'discord-messages',
  'properties.bootstrap.servers' = '${CONFLUENT_BOOTSTRAP_SERVER}',
  'properties.security.protocol' = 'SASL_SSL',
  'properties.sasl.mechanism' = 'PLAIN',
  'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.plain.PlainLoginModule required username="${CONFLUENT_API_KEY}" password="${CONFLUENT_API_SECRET}";',
  'scan.startup.mode' = 'latest-offset',
  'format' = 'json'
);
```

### 2. User Message Rate (Spam Detection)

Detects users sending too many messages in a short window.

```sql
CREATE TABLE user_message_rates WITH (
  'connector' = 'kafka',
  'topic' = 'user-message-rates',
  'format' = 'json'
) AS
SELECT 
  authorId,
  authorName,
  guildId,
  COUNT(*) as message_count,
  TUMBLE_START(event_time, INTERVAL '1' MINUTE) as window_start,
  TUMBLE_END(event_time, INTERVAL '1' MINUTE) as window_end
FROM discord_messages
GROUP BY 
  authorId, 
  authorName, 
  guildId, 
  TUMBLE(event_time, INTERVAL '1' MINUTE)
HAVING COUNT(*) > 10;  -- Flag users with >10 msgs/min
```

### 3. Channel Activity Monitor

Tracks message volume per channel for identifying hot spots.

```sql
CREATE TABLE channel_activity WITH (
  'connector' = 'kafka',
  'topic' = 'channel-activity',
  'format' = 'json'
) AS
SELECT 
  channelId,
  channelName,
  guildId,
  COUNT(*) as message_count,
  COUNT(DISTINCT authorId) as unique_users,
  TUMBLE_END(event_time, INTERVAL '5' MINUTE) as window_end
FROM discord_messages
GROUP BY 
  channelId, 
  channelName, 
  guildId, 
  TUMBLE(event_time, INTERVAL '5' MINUTE);
```

### 4. Member Events Table

```sql
CREATE TABLE member_events (
  type STRING,
  userId STRING,
  username STRING,
  guildId STRING,
  `timestamp` BIGINT,
  accountCreated BIGINT,
  event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
  WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
  'connector' = 'kafka',
  'topic' = 'discord-member-events',
  'properties.bootstrap.servers' = '${CONFLUENT_BOOTSTRAP_SERVER}',
  'properties.security.protocol' = 'SASL_SSL',
  'properties.sasl.mechanism' = 'PLAIN',
  'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.plain.PlainLoginModule required username="${CONFLUENT_API_KEY}" password="${CONFLUENT_API_SECRET}";',
  'scan.startup.mode' = 'latest-offset',
  'format' = 'json'
);
```

### 5. Raid Detection (Join Spike Alert)

Detects potential raids by monitoring join rate.

```sql
CREATE TABLE raid_alerts WITH (
  'connector' = 'kafka',
  'topic' = 'raid-alerts',
  'format' = 'json'
) AS
SELECT 
  guildId,
  COUNT(*) as join_count,
  CASE 
    WHEN COUNT(*) >= 10 THEN 'RAID_DETECTED'
    WHEN COUNT(*) >= 5 THEN 'ELEVATED'
    ELSE 'NORMAL'
  END as threat_level,
  TUMBLE_END(event_time, INTERVAL '1' MINUTE) as window_end
FROM member_events
WHERE type = 'member_join'
GROUP BY 
  guildId, 
  TUMBLE(event_time, INTERVAL '1' MINUTE)
HAVING COUNT(*) >= 5;
```

### 6. New Account Detection

Flags new accounts joining (common in raids).

```sql
CREATE TABLE new_account_joins WITH (
  'connector' = 'kafka',
  'topic' = 'new-account-alerts',
  'format' = 'json'
) AS
SELECT 
  userId,
  username,
  guildId,
  (`timestamp` - accountCreated) / 1000 / 60 / 60 / 24 as account_age_days,
  event_time
FROM member_events
WHERE type = 'member_join'
  AND (`timestamp` - accountCreated) < 7 * 24 * 60 * 60 * 1000;  -- Account < 7 days old
```

### 7. Moderation Results Aggregation

Aggregate moderation actions for analytics.

```sql
CREATE TABLE moderation_results (
  messageId STRING,
  action STRING,
  reason STRING,
  confidence DOUBLE,
  authorId STRING,
  guildId STRING,
  processedAt BIGINT,
  event_time AS TO_TIMESTAMP_LTZ(processedAt, 3),
  WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
  'connector' = 'kafka',
  'topic' = 'moderation-results',
  'format' = 'json'
);

CREATE TABLE moderation_stats WITH (
  'connector' = 'kafka',
  'topic' = 'moderation-stats',
  'format' = 'json'
) AS
SELECT 
  guildId,
  action,
  COUNT(*) as action_count,
  AVG(confidence) as avg_confidence,
  TUMBLE_END(event_time, INTERVAL '1' HOUR) as window_end
FROM moderation_results
WHERE action <> 'none'
GROUP BY 
  guildId, 
  action, 
  TUMBLE(event_time, INTERVAL '1' HOUR);
```

## Consuming Flink Results in the Bot

The bot can subscribe to the output topics to react to Flink-detected events:

```javascript
// Subscribe to raid alerts from Flink
await consumer.subscribe({ topic: 'raid-alerts' });

// Handle raid detection
consumer.run({
  eachMessage: async ({ message }) => {
    const alert = JSON.parse(message.value);
    if (alert.threat_level === 'RAID_DETECTED') {
      await activateRaidMode(alert.guildId);
    }
  }
});
```

## Benefits of Flink SQL

1. **Declarative** - Express complex aggregations in simple SQL
2. **Scalable** - Confluent manages the infrastructure
3. **Real-time** - Sub-second latency for windowed aggregations
4. **Exactly-once** - Guaranteed processing semantics
5. **Integrated** - Native Kafka connector, no extra infrastructure
