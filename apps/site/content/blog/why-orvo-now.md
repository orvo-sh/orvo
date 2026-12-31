---
title: Software has never been easier to build. What about running it?
description: Why I'm building Orvo, what has changed about developing software, and why I think understanding production should be part of every developer's workflow.
date: 2026-12-31
author: Decie
category: Product
cover: /blog/images/why-orvo-now.webp
coverAlt: Four simple crayon blocks above a tangle of winding green, red, pink and yellow paths.
coverWidth: 2400
coverHeight: 1260
featured: true
---

I've been thinking a lot about how much software development has changed over the past couple of years. Things that would have taken me days to implement can now take an afternoon. Sometimes less. And as someone who loves building software, I find that incredibly exciting.

But the moment I deploy something, I'm still responsible for it. If a request that normally takes 200ms suddenly takes two seconds, I need to understand why. If a deployment introduces a regression, I need to know what changed and who it affected. And I need to be able to do that even when I didn't personally write every line of code involved.

AI makes it easier to ship software. It doesn't make that software easier to understand when something goes wrong.

That's a big part of why I'm building Orvo.

## The part of building software that happens after you ship

While working on Orvo, I ran into a rather ironic problem: the deployment comparison page was telling me that there were no traces for a release. I knew there was traffic. I could see the traces elsewhere in the app.

Having the data wasn't the problem. Being able to connect it to the right deployment was.

It's a small example, but it's representative of a lot of time spent debugging software. Something doesn't add up. You check another screen, try a slightly different filter, look at a commit or two and eventually piece together what happened.

Picture a customer reporting that checkout is unusually slow. A dashboard can tell you that the 95th percentile latency has gone up, which is a good start. But you need to find the actual requests affected. Were they all running the new version of the service? Were they waiting for a database connection, or was the payment provider taking too long? Is there a log from the exact request you're investigating?

These are different questions about the same thing. I've wanted a monitoring tool that makes it easier to follow that line of enquiry without constantly having to start over.

This matters even more as more of us begin working with coding agents. I use them myself, and I don't think we're going back to a world where every part of a codebase is written by hand. But an agent that reads your source code can only tell you what it thinks should happen. To understand what actually happened in production, you need evidence from production.

## Why now?

There's a second development that I think is just as important as AI: OpenTelemetry.

For much of the history of application monitoring, the instrumentation you added to your code was tied to the service you chose to store and analyze the data. Changing monitoring tools could mean changing the application itself.

OpenTelemetry gives us an alternative. Its SDKs and common protocols let applications produce logs, metrics and traces independently of the backend that receives them. You can export to a different compatible backend, or use a Collector to send to more than one, without re-instrumenting the application.

It's no longer a particularly risky bet on an emerging project, either. In May 2026, [OpenTelemetry graduated from the CNCF](https://www.cncf.io/announcements/2026/05/21/cloud-native-computing-foundation-announces-opentelemetrys-graduation-solidifying-status-as-the-de-facto-observability-standard/).

For those of us building tools in this space, I think that opens up something interesting. We can spend less time convincing developers to install another proprietary SDK, and more time working on what happens once the telemetry arrives. How do you find something in it? How do you understand what changed? How much is it going to cost you to keep?

For someone building their first application, it also means the decision to instrument it doesn't have to be the same decision as which observability provider to use. That alone is a good reason to start instrumenting earlier.

## What I wanted from Orvo

One of the decisions I made fairly early on was to bring logs, metrics and traces into the same application. A metric can tell you there is a problem, a trace can narrow it down, and the logs can explain what happened along the way. I want moving between them to feel obvious.

The deployment history is important for the same reason. A chart showing that error rates went up at 2pm is much more useful if you can see that a service was deployed at roughly the same time, and then inspect the relevant telemetry. I want the release to be part of your investigation rather than something you have to look up in a separate tool.

I've also put a fair bit of time into the interface. I'm a big believer that tools we use to do complicated things don't need to feel complicated themselves. I don't want somebody to spend their first afternoon with Orvo learning where everything lives before getting any useful data out of it. Nor should a simple question require building an entire dashboard just to answer it.

Then there's cost. Smaller engineering teams don't necessarily have the time to forecast the size of every log line, number of hosts and seats they'll need in six months. I want Orvo's telemetry pricing to be understandable in terms of the volume of data you send, so you can make an informed decision about what to collect.

## Where AI fits into all of this

I didn't want an observability product that needed an AI assistant in order to be useful. The fundamentals have to work well on their own.

But there is something genuinely useful an assistant can do when it has access to the data required to answer a question. It can work through the traces, look for related errors, compare time ranges and save you some of the repetitive work. And it can do the same for a question from the agent you're already using to write your code, through an integration like MCP.

I call Orvo's built-in assistant Scout. What matters to me is that you can actually inspect the evidence behind an answer. If Scout points to a particular database span as the source of a slowdown, I want to be able to open that trace myself. A plausible explanation isn't the same as a correct one.

This isn't just an intuition. In the [2026 Stack Overflow developer survey](https://survey.stackoverflow.co/2026/ai/data/ai-trust), nearly half the respondents to the question about trust said they trust AI when they can readily verify the outcome. That's a useful principle to design around.

## Building Orvo in the open

Orvo is open source and built on OpenTelemetry. You can look through the code to see how it works, and you don't have to put Orvo-specific instrumentation into your application to start using it.

It's still early, and there's a lot I'd like to do better. I'd especially love to hear from engineers at smaller teams who have set up monitoring before, only to find that they spend more time maintaining it than actually using it. Where does the experience break down for you?

If you're curious about where I've got to so far, [Orvo is available to try](https://app.orvo.sh), and [the source code is on GitHub](https://github.com/orvo-sh/orvo).

I'm looking forward to seeing where this goes.

Decie
