# From T-SQL to Real-Time: Building an AI Discord Moderator with Flink SQL

*Your SQL skills are more valuable than ever—here's how to apply them to streaming data*

## Introduction

If you've spent years writing T-SQL queries, you might think real-time stream processing is a completely different world requiring new skills. Good news: it's not. The same SQL fundamentals you use daily—aggregations, window functions, filtering, and joins—translate directly to processing millions of events per second in real-time.

In this article, I'll walk through how I built an AI-powered Discord moderation bot that processes chat messages in real-time using Flink SQL on Confluent Cloud. The interesting part? The core logic is just SQL—SQL that would look familiar to any database professional.

## The Problem: Moderating Chat at Scale

Discord servers can have thousands of active users sending messages simultaneously. Traditional moderation approaches fall short:

- **Manual moderation** doesn't scale
- **Keyword blocklists** miss context ("I'll kill it in this game!" vs actual threats)
- **Batch processing** is too slow—toxic messages spread before you catch them

What we need is real-time analysis that can:
1. Detect spam (users flooding channels)
2. Identify coordinated attacks (raid detection)
3. Flag content for AI review
4. React within milliseconds

## The Architecture

```
Discord Messages → Kafka Topics → Flink SQL → Alert Topics → Bot Actions
                                     ↓
                              AI Analysis (Vertex AI)
```

Messages flow through Apache Kafka (think of it as an infinitely scalable message queue), get processed by Flink SQL for pattern detection, and trigger automated responses.

## Flink SQL: SQL for Streams

Here's where it gets interesting for SQL folks. Flink SQL looks almost identical to T-SQL, but instead of querying tables at rest, you're querying data in motion.

### Querying a Kafka Topic

In Confluent Cloud, Kafka topics appear as tables. Our Discord bot publishes messages to a `discord-messages` topic with JSON payloads:

```json
{
  "id": "1455909558739533928",
  "content": "hello everyone!",
  "authorId": "468176138007740428",
  "authorName": "john_doe",
  "channelId": "926350771136626689",
  "guildId": "925960593939234906",
  "timestamp": 1767186288295
}
```

To query this in Flink SQL:

```sql
SELECT 
  CAST(JSON_VALUE(CAST(val AS STRING), '$.authorName') AS STRING) as authorName,
  CAST(JSON_VALUE(CAST(val AS STRING), '$.content') AS STRING) as content
FROM `discord-messages`
LIMIT 10;
```

If you've used `JSON_VALUE()` in SQL Server 2016+, this is identical. The data just happens to be flowing continuously rather than sitting in a table.

## Window Functions: The Key Difference

Here's where streaming SQL diverges from traditional SQL. In T-SQL, when you write:

```sql
-- T-SQL: Count messages per user
SELECT 
  authorName,
  COUNT(*) as message_count
FROM Messages
WHERE timestamp > DATEADD(MINUTE, -1, GETDATE())
GROUP BY authorName
```

You're looking at a snapshot—data that already exists. But in streaming, data arrives continuously. How do you "group by the last minute" when the minute keeps moving?

Enter **tumbling windows**:

```sql
-- Flink SQL: Count messages per user in 1-minute windows
SELECT 
  JSON_VALUE(CAST(val AS STRING), '$.authorId') as authorId,
  JSON_VALUE(CAST(val AS STRING), '$.authorName') as authorName,
  COUNT(*) as message_count,
  window_start,
  window_end
FROM TABLE(
  TUMBLE(TABLE `discord-messages`, DESCRIPTOR($rowtime), INTERVAL '1' MINUTE)
)
GROUP BY 
  JSON_VALUE(CAST(val AS STRING), '$.authorId'),
  JSON_VALUE(CAST(val AS STRING), '$.authorName'),
  window_start,
  window_end
HAVING COUNT(*) > 3;
```

This creates non-overlapping 1-minute buckets. Every minute, Flink emits results for that window. The `$rowtime` is the event timestamp from Kafka—similar to how you'd use a datetime column in T-SQL.

### Window Types Comparison

| Window Type | T-SQL Equivalent | Flink SQL | Use Case |
|-------------|------------------|-----------|----------|
| Tumbling | `DATEPART(MINUTE, timestamp)` grouping | `TUMBLE(..., INTERVAL '1' MINUTE)` | Fixed, non-overlapping buckets |
| Hopping | Multiple overlapping queries | `HOP(..., INTERVAL '30' SECOND, INTERVAL '1' MINUTE)` | Sliding averages |
| Session | Gap-based grouping (complex) | `SESSION(..., INTERVAL '5' MINUTE)` | Activity sessions |

## Real Example: Spam Detection

Here's the actual spam detection job running in production:

```sql
-- Create output table (like creating a table that writes to Kafka)
CREATE TABLE user_message_rates (
  `authorId` STRING,
  `authorName` STRING,
  `guildId` STRING,
  `message_count` BIGINT,
  `window_start` TIMESTAMP(3),
  `window_end` TIMESTAMP(3)
) WITH (
  'connector' = 'confluent',
  'value.format' = 'json-registry'
);

-- Continuous INSERT (runs forever, processing new data)
INSERT INTO user_message_rates
SELECT 
  CAST(JSON_VALUE(CAST(val AS STRING), '$.authorId') AS STRING) as authorId,
  CAST(JSON_VALUE(CAST(val AS STRING), '$.authorName') AS STRING) as authorName,
  CAST(JSON_VALUE(CAST(val AS STRING), '$.guildId') AS STRING) as guildId,
  COUNT(*) as message_count,
  window_start,
  window_end
FROM TABLE(
  TUMBLE(TABLE `discord-messages`, DESCRIPTOR($rowtime), INTERVAL '1' MINUTE)
)
GROUP BY 
  JSON_VALUE(CAST(val AS STRING), '$.authorId'),
  JSON_VALUE(CAST(val AS STRING), '$.authorName'),
  JSON_VALUE(CAST(val AS STRING), '$.guildId'),
  window_start,
  window_end
HAVING COUNT(*) > 3;
```

The key insight: this `INSERT INTO ... SELECT` runs continuously. It's not a one-time query—it's a deployed job that processes every message as it arrives, forever, until you stop it.

## Raid Detection with CASE Expressions

Detecting coordinated attacks uses the same CASE logic you'd write in T-SQL:

```sql
INSERT INTO raid_alerts
SELECT 
  CAST(JSON_VALUE(CAST(val AS STRING), '$.guildId') AS STRING) as guildId,
  COUNT(*) as join_count,
  CASE 
    WHEN COUNT(*) >= 10 THEN 'RAID_DETECTED'
    WHEN COUNT(*) >= 5 THEN 'ELEVATED'
    ELSE 'NORMAL'
  END as threat_level,
  window_start,
  window_end
FROM TABLE(
  TUMBLE(TABLE `discord-member-events`, DESCRIPTOR($rowtime), INTERVAL '1' MINUTE)
)
WHERE JSON_VALUE(CAST(val AS STRING), '$.type') = 'member_join'
GROUP BY 
  JSON_VALUE(CAST(val AS STRING), '$.guildId'),
  window_start,
  window_end
HAVING COUNT(*) >= 5;
```

When 5+ users join within a minute, this emits an alert. At 10+, it's classified as a raid. The downstream bot consumes these alerts and automatically enables slowmode or verification requirements.

## What About the AI Part?

The Flink SQL jobs handle pattern detection—things that are computationally cheap and rule-based. But some moderation decisions require understanding context:

- "I'm going to kill it!" (gaming context = fine)
- "I'm going to kill you!" (threat = not fine)

For these, messages flagged by initial filters get sent to Google's Vertex AI (Gemini model) for contextual analysis. The AI returns a confidence score and recommended action.

This tiered approach is cost-effective:
1. **Tier 1**: Banned word filter (instant, free)
2. **Tier 2**: Heuristic patterns via Flink SQL (fast, cheap)
3. **Tier 3**: AI analysis (slower, costs per request—only for ambiguous cases)

## Lessons Learned

### 1. Views Don't Work Like You'd Expect

In T-SQL, you'd create a view to simplify complex JSON parsing:

```sql
-- This doesn't work well in Confluent Flink
CREATE VIEW parsed_messages AS
SELECT JSON_VALUE(...) as field1, ...
FROM raw_messages;
```

Views in streaming SQL don't carry watermarks (timing information) forward, breaking window operations. Instead, inline the JSON parsing in your final query.

### 2. The Syntax Varies by Platform

Confluent Cloud Flink has its own dialect. Standard Flink uses `PROCTIME()` for processing time; Confluent uses `$rowtime`. Always check your platform's documentation.

### 3. Think in Events, Not State

The mental shift: you're not querying "what is the current count?" but rather "emit a result whenever the count exceeds threshold in any window." Results flow out continuously.

## Getting Started

If you want to experiment:

1. **Confluent Cloud** offers a free trial with Flink SQL included
2. **Start simple**: Query a topic with `SELECT ... LIMIT 10` to see your data
3. **Add windows**: Wrap your query in `TUMBLE()` to aggregate over time
4. **Deploy**: Change `SELECT` to `INSERT INTO` to make it a continuous job

## Conclusion

Real-time stream processing isn't a departure from SQL—it's an evolution. The aggregations, filters, joins, and window functions you've mastered in T-SQL apply directly. The difference is that instead of querying data at rest, you're processing it as it flows.

For this Discord moderator, Flink SQL handles the heavy lifting of pattern detection across thousands of messages per second, while AI handles the nuanced decisions. The result is moderation that's both fast and intelligent.

The SQL skills you have are more relevant than ever. The data just moves faster now.

---

*The complete source code for this project is available on GitHub. Built for the Confluent + Google Cloud Hackathon 2024.*

## About the Author

[Your bio here]

---

**Tags**: Flink SQL, Stream Processing, Real-Time Analytics, Kafka, AI, Discord, Confluent Cloud
