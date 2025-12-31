# Demo Script for Discord AI Moderator

Use this script when recording your hackathon demo video.

## Setup (Before Recording)

1. Have the bot running: `npm start`
2. Have the dashboard open: `http://localhost:3000`
3. Have Discord open with your test server
4. Have Confluent Cloud console open (Topics view)

---

## Demo Flow (3-5 minutes)

### 1. Introduction (30 seconds)

> "Hi, I'm [Name] and this is Discord AI Moderator - a real-time AI moderation system built with Confluent Cloud and Google Vertex AI."
>
> "The problem: Discord servers face constant moderation challenges. Traditional bots use keyword matching which misses context. Human moderators can't scale."
>
> "Our solution: An AI that understands context, processes messages in real-time through Kafka, and learns your server's culture."

### 2. Show the Architecture (30 seconds)

> "Here's how it works:"
> 
> [Show architecture diagram from README]
>
> "Messages flow from Discord through Confluent Kafka, get processed by our tiered system, and Gemini AI makes context-aware decisions."

### 3. Live Demo - Normal Messages (45 seconds)

> "Let me show you it in action."

[In Discord, send these messages:]
- "Hey everyone, what's up?"
- "This game is killing it!"
- "GG EZ"

[Show terminal logs]

> "Notice these pass through Tier 1 - no AI needed, zero cost."

### 4. Live Demo - AI Moderation (60 seconds)

> "Now let's see the AI in action."

[Send a message that triggers AI:]
- "You're such an idiot, I hate everyone here"

[Show terminal logs with AI analysis]

> "The AI detected toxicity with 0.85 confidence and issued a warning. Notice it understood this was a directed insult, not just profanity."

[Send an educational message:]
- "The word 'bitch' actually means a female dog"

> "And here - the AI understands this is educational, not an insult. Context matters."

### 5. Show Dashboard (45 seconds)

[Switch to dashboard at localhost:3000]

> "Server admins get a full dashboard to manage the bot."

[Show each section:]
- "Real-time stats - messages processed, actions taken, cost savings"
- "Custom rules - admins can add rules the AI will enforce"
- "Banned words - instant blocking without AI cost"
- "Sensitivity slider - adjust how strict the AI is"
- "Live mod log - see all actions in real-time"

### 6. Show Confluent Cloud (30 seconds)

[Switch to Confluent Cloud console]

> "All messages flow through Confluent Kafka topics."

[Show topics and message flow]

> "We also use Flink SQL for real-time aggregations like raid detection and spam scoring."

### 7. Cost Efficiency (30 seconds)

[Show filter stats in dashboard or terminal]

> "The tiered system is key to cost efficiency. Tier 1 and 2 are free - only suspicious messages go to AI."
>
> "In testing, we've seen 80-90% reduction in AI API costs compared to analyzing every message."

### 8. Conclusion (30 seconds)

> "Discord AI Moderator shows how Confluent's real-time streaming combined with Google's AI creates something neither could do alone."
>
> "Real-time data in motion, intelligent AI decisions, and a production-ready system."
>
> "Thank you!"

---

## Key Points to Emphasize

1. **Real-time** - Sub-second from message to action
2. **Context-aware** - AI understands nuance
3. **Cost-efficient** - Tiered system minimizes API costs
4. **Full Confluent stack** - Kafka + Flink SQL
5. **Production-ready** - Dashboard, logging, raid protection

## Backup Talking Points

If asked about:

**Scalability:**
> "Kafka partitioning allows horizontal scaling. Each partition can be processed independently."

**Why not just use ChatGPT API directly?**
> "Kafka gives us durability, replay capability, and decouples the bot from the AI. If AI is slow, messages queue. We can also add more consumers."

**Flink SQL:**
> "Flink handles windowed aggregations - counting joins per minute for raid detection, message rates for spam. This runs continuously on Confluent Cloud."

**Cost at scale:**
> "At 1M messages/day, with 90% filtered by Tier 1/2, we'd only send 100K to AI. At Gemini's pricing, that's roughly $7.50/day."
