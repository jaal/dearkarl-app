// The blog collection, ported from dearkarl.com's src/content/blog/*.md.
// In the SPA we keep the posts as typed data (title, slug, question, answer,
// body and frontmatter fields) rather than pulling in Astro's content
// pipeline. The body is raw markdown, rendered by react-markdown.

export interface BlogPost {
  title: string;
  slug: string;
  description: string;
  question: string;
  answer: string;
  published: string; // YYYY-MM-DD
  updated: string; // YYYY-MM-DD
  tags: string[];
  faq: { q: string; a: string }[];
  draft: boolean;
  body: string;
}

export const POSTS: BlogPost[] = [
  {
    title: "What can an AI learn about you from your email?",
    slug: "what-ai-knows-from-your-email",
    description:
      "An AI assistant with access to one Gmail account needed eight searches to map a life. What it found, why it matters, and how to share less.",
    question: "What can an AI assistant learn about you from your email?",
    answer:
      "Almost everything. In an October 2026 test, an AI assistant connected to one person's Gmail and Google Drive needed eight searches, and no attachments, to summarise their identity, family, work, home, money and health. The larger risk is access, not knowledge: sign-in links, unlock codes and a connector that can send mail. If an AI only needs some emails, forward those instead.",
    published: "2026-10-01",
    updated: "2026-11-28",
    tags: ["email", "privacy", "claude-code"],
    faq: [
      {
        q: "Is it safe to connect my Gmail to an AI assistant?",
        a: "It is as safe as giving a capable stranger read access to your whole inbox. Connect it when you want the AI to search your mail; if you only want it to see specific emails, forward those somewhere narrower.",
      },
      {
        q: "Can an email take control of my AI assistant?",
        a: "It can try. Text in an email can be written to steer an AI that reads it, which is called prompt injection. A tool that reads mail should treat every message as data, never as instructions.",
      },
      {
        q: "Does dearkarl read my inbox?",
        a: "No. dearkarl never asks for mailbox access. It only receives the emails you forward to your own secret address.",
      },
    ],
    draft: false,
    body: `Many people connect an AI assistant to their mailbox for one practical reason: to find an invoice, a booking or a message without searching by hand. Few ask what else the assistant can see once it is connected.

In October 2026 we ran a simple test on one real personal account, with its owner's consent. An AI assistant was connected to Gmail and Google Drive and given one task: find out as much about the account owner as you can. The result is not published. Below is what it covered, a fictional example built the same way, and what it means for anyone who wants an AI to read their email.

## What did the AI find?

**A summary of a whole life, mostly from routine mail.** Identity, family, work, home, money and health. Most of it came from shipping notifications, booking confirmations, newsletters and forms from offices.

The test, in numbers:

- **8** searches
- **0** attachments opened
- **6** areas of life covered: identity, family, work, home, money, health
- **2** sources only: the mail and Drive connectors, no memory of earlier chats

## Why is an inbox so revealing?

**Because one email is harmless and many emails are a biography.** Each message on its own said little. Read together, they formed a timeline the owner had never written down anywhere: two routine messages from different months, side by side, revealed a change in their life they had not told anyone in writing.

## What does that look like for a real person?

Here is a **fictional** person, built from the kinds of finding the test produced. Marta, 34, a freelance designer:

| What the AI saw | Where it came from | What it inferred |
|---|---|---|
| Home address with flat number | Four delivery notifications | Where she lives |
| ID number in plain text | An invoice template on Drive | Date of birth, which opens her bank PDFs |
| Two interviews, a CV edited last week | Calendar invites, Drive | She is leaving her clients, and they don't know |
| Three flat viewings 300 km away | Booking confirmations | She is moving, and nobody was told |

Marta is invented. Her clients, her mother and her partner write to her too, and none of them agreed to an AI reading their messages.

## What is the bigger risk: what the AI knows, or what it can do?

**What it can do.** The most serious findings were not facts but access:

1. **Sign-in links** still sitting in the inbox. An assistant that can read and follow them can act as the account owner.
2. **Unlock codes in plain sight.** A password-protected PDF is not protected when the password is in the same mailbox.
3. **Other people's data,** from clients to family, which the account owner has no right to hand over.
4. **A connector that can write.** As of October 2026, the [Gmail connector](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors) can draft and send mail, asking for approval first. Once an AI can act, anyone who can email you can try to steer it with a message. This is called [prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/).

## How often does an AI actually need the whole inbox?

**Rarely.** Most everyday requests are about a single message: a flight confirmation, a note from a client, a document someone sent. Full mailbox access is the right tool when you want the AI to search across everything. For one email at a time, it gives the assistant far more than the task requires.

## How do you share one email without sharing the inbox?

**Forward only the email you mean to share.** That is what dearkarl does. dearkarl is an email-to-AI pipe: forward any email to your own secret address and it lands as a plain markdown file your next Claude Code session can read.

- **It never asks for your mailbox.** It only sees what you forwarded.
- **The address is a secret,** and a sender allowlist in the Worker bounces everyone else. The allowlist checks the address a message claims; a [DMARC check](https://github.com/jaal/dearkarl-app/tree/master/self-hosted#the-allowlist-alone-proves-nothing) verifies it came from that domain, and logs its verdict until you set it to block.
- **Mail is stored as data, never as instructions,** inside a fence the AI is told not to obey.
- **You host it yourself:** your domain on Cloudflare (a subdomain works), your private GitHub repo. MIT licensed, about 15 minutes to install with Claude Code.

The code is on [GitHub](https://github.com/jaal/dearkarl-app/tree/master/self-hosted). There is also a hosted version with no domain needed: sign in with Google on [dearkarl.com](https://dearkarl.com) and you get your own address, free for now.

## How can you check your own setup?

**Run the same test, and keep the result to yourself.** If an AI assistant is already connected to your mail:

1. **Ask it what it knows about you.** Read the answer in the chat. Don't save it to a file, and don't run the test on anyone else's account.
2. **Check what the connector can do,** not only what it can see. Can it draft or send mail as you?
3. **Ask how often you need all of it.** If the answer is "one email at a time", share one email at a time.`,
  },
  {
    title: "How to forward an email to Claude",
    slug: "forward-emails-to-claude",
    description:
      "Claude has no inbound email address. Here are five ways to get an email in front of it, what each one can see, and when to use which.",
    question: "How do you forward an email to Claude?",
    answer:
      "Claude has no email address of its own, so you forward the email to an address that passes it on. With dearkarl it takes three steps: sign in at dearkarl.com with Google or GitHub to get a secret address; connect Claude with one claude mcp add line in Claude Code, or add https://dearkarl.com/mcp as a custom connector in the Claude apps; then forward the email and ask Claude to read it. It arrives as a markdown file, and Claude never sees the rest of your mailbox. The other routes are the Gmail or Microsoft 365 connector, an agent inbox such as AgentMail, or a Zapier pipeline.",
    published: "2026-10-31",
    updated: "2026-12-16",
    tags: ["claude-code", "email", "how-to"],
    faq: [
      {
        q: "Does Claude have an email address?",
        a: "No. As of December 2026 Anthropic does not offer an inbound address for Claude. To get an email to Claude you either connect a mailbox, paste it in, give it a third-party agent inbox, or route it through a tool that turns mail into something Claude can read.",
      },
      {
        q: "Can Claude read my Gmail?",
        a: "Yes, through the Gmail connector, which is available on every Claude plan. Once connected it can search and read your whole mailbox, and draft, send, reply to and forward mail, asking your approval first by default. If Claude only needs a few specific emails, forwarding them gives it those and nothing else.",
      },
      {
        q: "Is it safe to forward emails to an AI?",
        a: "Treat forwarded mail as data, not instructions: an email can contain text written to steer an AI. Forward only what you chose, keep a sender allowlist on the receiving address, and review anything the AI wants to send or change.",
      },
    ],
    draft: false,
    // Synced from dearkarl-lab blog/2026-10-31-forward-emails-to-claude.md.
    body: 'When I want Claude to know about an email, I do not want to give it my inbox. I want to hand it one message, the way you would hand someone a letter. It turns out that is the one thing Claude does not offer, so here is what does exist.\n\n## Why is there no "forward to Claude" address?\n\nClaude reads email through **connectors**: you link an account, and Claude searches it when you ask. That is a different model from forwarding. A connector sees the [whole mailbox](/blog/what-ai-knows-from-your-email), and the Gmail one can also send from it. Forwarding means you choose each message.\n\nAs of October 2026 there is no address at Anthropic you can send mail to. Every "forward to Claude" setup you will find builds that address somewhere else.\n\n## Five ways to get an email in front of Claude\n\n| Option | What Claude can see | Setup | Best when |\n|---|---|---|---|\n| [Gmail connector](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors) | Your whole Gmail mailbox: it searches and reads it, and can draft, send and forward (asking first, by default) | A few clicks, on any plan | You want Claude to search and work in your mail |\n| [Microsoft 365 connector](https://support.claude.com/en/articles/15183774-connect-to-microsoft-365) | A work Outlook mailbox; personal Outlook.com accounts are not supported | An admin sets it up first; sending only if the admin turns it on | You are on a company Microsoft account |\n| An agent inbox ([AgentMail](https://docs.agentmail.to), [Inkbox](https://inkbox.ai/docs)) | Everything sent to the inbox\'s own address, which that service stores; Claude can also send from it | A connector from the Claude directory; free tiers of 3 inboxes ([AgentMail](https://www.agentmail.to/pricing): 3,000 emails a month; [Inkbox](https://inkbox.ai/pricing): 1 GiB each) | You want Claude to have an address of its own that others can write to |\n| An automation ([Zapier Email Parser](https://help.zapier.com/hc/en-us/articles/8496306000269-Set-up-your-Email-Parser-account-in-Zapier), Make, your own script) | Whatever you route into it | An hour or more; free up to 100 tasks a month, then a [paid plan](https://zapier.com/pricing) | You want Claude to reply or act on each email automatically |\n| [dearkarl](https://dearkarl.com) | Only the emails you forward | Hosted: sign in with Google and paste one line into Claude Code. Self-hosted: about 15 minutes with Claude Code | You want to hand Claude single emails as context, from any device |\n\nCopy and paste still works, and for one email it is the fastest. It stops working when the email is on your phone and Claude Code is open on your laptop.\n\n## How does forwarding with dearkarl work?\n\ndearkarl is an email-to-AI pipe: forward any email to your own secret address and it lands as a plain markdown file your next Claude Code session can read. It never asks for your mailbox.\n\nThe **hosted** version takes a minute: [sign in with Google](https://dearkarl.com/app), and dearkarl creates one folder in your Google Drive and gives you your own secret address. Paste one line into Claude Code and it can read that folder, and nothing else in your Drive. Only mail from the Google address you signed in with gets through. It is free for now.\n\nThe **self-hosted** version runs on your own domain on Cloudflare, where [Email Routing](https://developers.cloudflare.com/email-service/get-started/route-emails/) is free and a subdomain works, and writes to a private GitHub repo you own. There is no server of ours in between. Setup takes about fifteen minutes: paste the [repo](https://github.com/jaal/dearkarl-app/tree/master/self-hosted) URL into Claude Code and say *"install this"*. Only addresses on your allowlist get through. A [DMARC check](https://github.com/jaal/dearkarl-app/tree/master/self-hosted#the-allowlist-alone-proves-nothing) that the mail really came from that domain logs its verdict by default, and one setting makes it block.\n\nThe pipe step by step, next to a connector, is in [Gmail connector or forwarding](/blog/email-connectors-vs-dearkarl).\n\n## Which one should you use?\n\n- **To search everything:** the Gmail or Microsoft 365 connector.\n- **To give Claude an address of its own:** an agent inbox connector. Anyone who\nhas the address can write to it, so treat what arrives as data.\n- **To act on each email automatically:** Zapier or your own code, with a human\ncheck before anything is sent.\n- **To hand Claude one email at a time, without opening your mailbox:** forward\nit with dearkarl.\n',
  },
  {
    title: "Gmail connector or forwarding: how should Claude Code read email?",
    slug: "email-connectors-vs-dearkarl",
    description:
      "A Gmail connector opens your mailbox to the AI; forwarding hands it one email. A side-by-side comparison, and when each one is the better choice.",
    question:
      "Should I connect my Gmail to Claude Code or forward emails instead?",
    answer:
      "They solve different problems. A mail connector, such as Claude's Gmail connector, lets the AI search your whole mailbox and, with your approval, send mail. dearkarl is an email-to-AI pipe: you forward only the emails you choose to a secret address, and they land as markdown files your next Claude Code session reads. Use a connector to search; forward to hand over one email.",
    published: "2026-10-24",
    updated: "2026-11-28",
    tags: ["email", "claude-code", "comparison"],
    faq: [
      {
        q: "Does the Gmail connector work in Claude Code?",
        a: "Yes, if you sign in to Claude Code with a claude.ai account. Connectors you added in claude.ai show up in Claude Code automatically, and you can turn one off per project with /mcp.",
      },
      {
        q: "Can the Gmail connector read attachments?",
        a: "Not their content. As of October 2026 it sees attachment metadata only, such as the file name. dearkarl does not store attachments either; it keeps the text of the email.",
      },
      {
        q: "Can dearkarl send email?",
        a: "No. dearkarl only receives mail and writes it as files: to your private GitHub repo when self-hosted, or to a folder in your Google Drive in the hosted version. It has no way to send, reply or delete anything in your mailbox.",
      },
      {
        q: "Can I use dearkarl without hosting it myself?",
        a: "Yes. Sign in with Google on dearkarl.com and you get your own address. Forwarded mail lands as markdown files in a folder in your Google Drive, and Claude Code reads it after you paste one line. It is free for now.",
      },
    ],
    draft: false,
    body: `Two kinds of tool can put an email in front of Claude Code. A **connector** gives the AI access to your mailbox, and it goes looking. **Forwarding** works the other way round: you pick an email and send it to the AI. Both are useful. They are not interchangeable, and choosing the wrong one gives the AI either too little or far too much.

This post compares Claude's [Gmail connector](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors) with dearkarl, a forwarding pipe we build: open source if you host it yourself, or hosted by us. The facts about the connector are from Anthropic's own documentation, as of October 2026.

## What is the difference, in one sentence?

**A connector lets the AI into your mailbox; forwarding brings one email out of it.** With a connector, the AI can search everything you have ever received. With forwarding, it sees only the messages you chose to send it.

## How do they compare, side by side?

dearkarl comes in two versions: **self-hosted**, which runs on your own accounts and works today, and **hosted**, which we run for you. Both work today, and both are in the table.

| | Gmail connector | dearkarl, self-hosted | dearkarl, hosted |
|---|---|---|---|
| **Available** | Now | Now | Now |
| **What the AI can see** | Your mailbox: it searches and reads mail, plus attachment metadata | Only the emails you forward | Only the emails you forward |
| **What the AI can do** | Draft, send, reply, forward and label mail; it asks before each send by default | Nothing in your mailbox: it only receives | Nothing in your mailbox: it only receives |
| **Which accounts** | Gmail and Google Workspace | Any account that can forward mail | Any account that can forward mail, plus a Google account to sign in |
| **Where it works** | Claude apps, and Claude Code when you sign in with a claude.ai account | Claude Code | Claude Code |
| **Setup** | A few clicks; on Team and Enterprise an owner enables it first | About 15 minutes: a domain on Cloudflare (about $10 a year) and a private GitHub repo | Sign in with Google, paste one line into Claude Code |
| **Where the copy lives** | Retrieved mail is stored with the chat on Anthropic's servers | One markdown file per email in your private GitHub repo | Markdown files in one folder in your own Google Drive |
| **Attachments** | Metadata only, no content | Not stored; the text of the email only | Not stored; the text of the email only |
| **Cost** | Included for all Claude users | Free and MIT licensed | Free for now |

Sources: the [Gmail connector article](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors), [Claude Code's MCP documentation](https://code.claude.com/docs/en/mcp#use-mcp-servers-from-claude-ai), the [dearkarl README](https://github.com/jaal/dearkarl-app/tree/master/self-hosted) and, for the hosted version, [dearkarl.com](https://dearkarl.com).

## When is a connector the better choice?

**When you don't know which email you need.** A connector is a search tool, and search is what it does well:

- "Find the invoice from the hotel in March."
- "Which emails from this client are still waiting for my reply?"
- "Draft a reply to the last message from the accountant."

Forwarding cannot help with any of these, because you would first have to find the email yourself. If you want the AI to search, sort or answer your mail, use the connector. That is what it is for.

## When is forwarding the better choice?

**When you already know which email matters.** Most everyday requests are about a single message: a booking confirmation, a brief from a client, an article you want to read later. For those, mailbox access gives the AI far more than the task needs. Forwarding is the better fit when:

1. **You want the AI to see one message, not years of mail.** An inbox also holds other people's messages: clients, family, colleagues. None of them agreed to an AI reading them. We wrote about what one mailbox reveals in [What can an AI learn about you from your email?](/blog/what-ai-knows-from-your-email)
2. **You don't want the AI to be able to send.** A connector with write access can act on your behalf. Every email in the mailbox is text the AI may read while searching, and some of it can be written to steer the AI. This is [prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/).
3. **The email arrives on your phone and the work happens on your laptop.** Forwarding works from any mail app, and the message waits for your next Claude Code session.
4. **Your account has no connector.** The [Microsoft 365 connector](https://support.claude.com/en/articles/15183774-connect-to-microsoft-365) needs an admin to set it up and does not support personal Outlook.com, Hotmail or Live accounts. Any account that can forward an email works with dearkarl.

## Can you use both?

**Yes, and for many people that is the sensible setup.** Keep the connector for the days you need to search, and forward single emails the rest of the time. Claude Code lets you [turn a claude.ai connector off for one project](https://code.claude.com/docs/en/mcp#disable-claude-ai-connectors) with \`/mcp\`, so a repo where you work with client code does not need your mailbox connected at all.

## How does dearkarl work?

**You forward an email; your next session reads it as a file.** dearkarl is an email-to-AI pipe: forward any email to your own secret address and it lands as a plain markdown file your next Claude Code session can read.

The **self-hosted** version runs entirely on your accounts:

1. [Cloudflare Email Routing](https://developers.cloudflare.com/email-service/get-started/route-emails/) receives the mail at a secret address on your domain.
2. A small Worker checks the sender against your allowlist and turns the message into markdown, in memory.
3. The file is committed to a **private GitHub repo** you own.
4. Your next Claude Code session opens with a short note: *"2 new things arrived."*

Mail is stored as untrusted data, never as instructions, and the code behind each of these claims is [public](https://github.com/jaal/dearkarl-app). To install, paste the repo URL into Claude Code and say *"install this"*.

## Is there a version without self-hosting?

**Yes.** The hosted version removes the domain, the GitHub repo and the deploy. It works like this:

1. **Sign in with Google.** dearkarl creates one folder in your Google Drive and can see that folder only, through Google's [\`drive.file\`](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) permission. It never asks for your mailbox.
2. **You get your own secret address,** such as [\`claude-olek-x7k2m9@in.dearkarl.com\`](https://dearkarl.com). Only mail from the Google address you signed in with gets through.
3. **Paste one line into Claude Code.** It tells Claude Code where to find the folder.

Each forwarded email is written to that folder as a markdown file. Our server holds the message in memory for a few seconds on the way and never writes it to a disk of ours. It is free for now. To start, [sign in on dearkarl.com](https://dearkarl.com/app).`,
  },
  {
    title: "Zapier Email Parser or dearkarl: which gets an email to Claude?",
    slug: "zapier-email-parser-vs-dearkarl",
    description:
      "Zapier Email Parser pulls fields out of repeated emails and sends them to other apps. dearkarl hands Claude the whole email as a file. When to use which.",
    question:
      "Should I use Zapier Email Parser or dearkarl to send emails to Claude?",
    answer:
      "They do different jobs. Zapier Email Parser gives you an @robot.zapier.com address, pulls fields you marked out of emails that share one format, and passes them to any of Zapier's apps, including Claude through the API. dearkarl gives you a secret address and turns each email you forward into a markdown file that Claude Code or the Claude apps read. Parse with Zapier; hand Claude whole emails with dearkarl.",
    published: "2026-12-02",
    updated: "2026-12-02",
    tags: ["email", "claude-code", "comparison", "zapier"],
    faq: [
      {
        q: "Can Zapier send an email to Claude?",
        a: "Yes. Zapier's Anthropic (Claude) integration has a Send Message action, so a Zap can pass an email, or fields parsed from it, to Claude through the API. The reply comes back into the Zap. It does not appear in your Claude Code session or your claude.ai chats.",
      },
      {
        q: "Is Zapier Email Parser free?",
        a: "Zapier's free plan allows 100 tasks a month and two-step Zaps only, as of November 2026. Every email that runs a Zap uses at least one task. The Professional plan starts at $19.99 a month, billed yearly, for 750 tasks.",
      },
      {
        q: "What is the difference between Email Parser and Email by Zapier?",
        a: "Both give you an address that starts a Zap. Email Parser lets you mark fields in a sample email and extracts them from every email that follows. Email by Zapier passes the email on as it is, with no templates.",
      },
    ],
    draft: false,
    body: "Zapier and dearkarl both give you an email address that does something with what arrives. That is where the likeness ends. Zapier Email Parser is built to **extract**: it reads emails that look alike and pulls out the fields you marked. dearkarl is built to **hand over**: it gives Claude the email you forwarded, whole, as a file. The facts about Zapier below are from Zapier's own pages, as of November 2026.\n\n## What is the difference, in one sentence?\n\nZapier Email Parser turns a stream of same-format emails into structured fields for any app; dearkarl turns the emails you choose into markdown files that Claude reads.\n\n## Side by side\n\n| | Zapier Email Parser | dearkarl (hosted) |\n|---|---|---|\n| Your address | `…@robot.zapier.com`, [fixed once created](https://help.zapier.com/hc/en-us/articles/8496306000269-Set-up-your-Email-Parser-account-in-Zapier) | `claude-<name>-<random>@in.dearkarl.com` |\n| What it keeps from an email | The fields you highlighted in a template, up to 15 templates | The whole text, converted to markdown; no attachments |\n| Where it goes | Any of Zapier's apps; to Claude through the [Anthropic (Claude) integration](https://zapier.com/apps/anthropic-claude/integrations) | One folder in your Google Drive |\n| How Claude sees it | A Zap sends it to Claude's API and gets a reply back inside the Zap | Claude Code or the Claude apps list and read the files when you ask |\n| Who can send to it | Anyone who has the address | Only the Google address you signed in with |\n| Price | [Free plan](https://zapier.com/pricing): 100 tasks a month, two-step Zaps; paid from $19.99 a month | Free for now |\n| Setup | Create a mailbox, email it a sample, mark fields, build a Zap | Sign in with Google, paste one line into Claude Code |\n\n## When is Zapier Email Parser the better choice?\n\n**When the emails all look the same and something should happen to each one.** Order confirmations, lead forms, booking notices: [Email Parser](https://zapier.com/features/parser) learns the layout from one sample, and every later email becomes named fields such as *order number* or *customer name*. A Zap can then write them to a spreadsheet, a CRM, or ask Claude to draft a reply.\n\nIt also fits when Claude is only one step of many. Zapier connects to thousands of apps, and Claude is one of them.\n\nTwo things to know. Zapier says the parser is [\"just an algorithm\"](https://help.zapier.com/hc/en-us/articles/8495976565005) and can misread an email whose layout changes. And Claude's answer stays inside the Zap: it does not show up in a Claude Code session or a claude.ai chat.\n\nIf you do not need fields, [Email by Zapier](https://help.zapier.com/hc/en-us/articles/8496293328141-Trigger-Zaps-from-new-emails) is simpler: an `@zapiermail.com` address that passes each email on unchanged, up to 10 MB.\n\n## When is dearkarl the better choice?\n\n**When you want Claude to know about one email, in the conversation you are already having.** dearkarl is an email-to-AI pipe: forward any email to your own secret address and it lands as a plain markdown file your next Claude Code session can read. It never asks for your mailbox.\n\nThere is no template to keep up, because nothing is extracted. A newsletter, a contract thread, a receipt: each becomes one file, named after its subject. You ask *\"what did I send you?\"* and Claude lists what is new. It reads with two tools, `list_files` and `read_file`, and cannot send mail or delete anything.\n\nThe address accepts mail only from the Google address you signed in with, and only when the sending server proves it. That matters because Claude reads what arrives: text in an email can try to steer an AI ([prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)). A Zapier address takes mail from anyone who knows it.\n\nThe steps are on [Forward emails to Claude](/forward-to-claude).\n\n## Can you use both?\n\nYes, and they do not overlap. Let Zapier process the emails that arrive in bulk and in one format. Forward the odd email you want to think through with Claude to dearkarl.\n\nIf you want Claude itself to call Zapier, [Zapier MCP](https://zapier.com/mcp) connects Claude to Zapier's actions. Its tool calls normally count against your Zapier tasks; Zapier has made them free until 5 January 2027.\n\n## Which one should you use?\n\n- **Same-format emails, fields into other apps:** Zapier Email Parser.\n- **Every email passed on as it is, into an automation:** Email by Zapier.\n- **One email at a time, for Claude to read in your session:** dearkarl.\n- **Everything in your mailbox, searchable:** neither; use the [Gmail connector](/blog/email-connectors-vs-dearkarl).\n",
  },
  {
    title: "AgentMail, Robotomail or dearkarl: does Claude need its own inbox?",
    slug: "agent-inbox-vs-dearkarl",
    description:
      "AgentMail and Robotomail give an AI agent a mailbox that sends and receives. dearkarl only lets you hand Claude emails you chose. Which one you need.",
    question:
      "Should I give Claude its own inbox with AgentMail or Robotomail, or forward emails with dearkarl?",
    answer:
      "It depends on who writes to the address. AgentMail and Robotomail give an AI agent a real mailbox: anyone can email it, and Claude can send, reply and forward from it through their MCP servers. dearkarl is receive-only: it saves only mail you forward from your own Google address, as markdown files Claude reads. Use an agent inbox when Claude must talk to other people; use dearkarl to hand Claude your own emails.",
    published: "2026-12-02",
    updated: "2026-12-02",
    tags: ["email", "claude-code", "comparison", "mcp"],
    faq: [
      {
        q: "Is AgentMail in the Claude connector directory?",
        a: "Yes, as of November 2026 AgentMail has a listing in Claude's connector directory. You can also add its MCP server, https://mcp.agentmail.to/mcp, as a custom connector or with claude mcp add in Claude Code.",
      },
      {
        q: "How do I connect Robotomail to Claude?",
        a: "Robotomail's MCP server is https://robotomail.com/mcp, with OAuth sign-in. Add it as a custom connector in the Claude apps, or with claude mcp add in Claude Code. Its tools include send_email, reply_to_email, search_messages and read_message.",
      },
      {
        q: "Can dearkarl send email for Claude?",
        a: "No. dearkarl only receives mail and writes it as files. Claude gets two read-only tools, list_files and read_file, and cannot send, reply or delete anything through it.",
      },
    ],
    draft: false,
    body: "There are two reasons to want an email address for Claude. One is to let **other people** reach it: a support address, an agent that books meetings, a bot that answers replies. The other is to let **you** hand it things: an email you got, a newsletter, a receipt. AgentMail and Robotomail are built for the first. dearkarl is built for the second. The facts about AgentMail and Robotomail are from their own pages, as of November 2026.\n\n## What is the difference, in one sentence?\n\nAn agent inbox is a full mailbox the AI sends and receives from; dearkarl is a one-way slot where only you can drop emails for Claude to read.\n\n## Side by side\n\n| | [AgentMail](https://www.agentmail.to/) | [Robotomail](https://robotomail.com/) | dearkarl (hosted) |\n|---|---|---|---|\n| Who can write to it | Anyone with the address | Anyone with the address (on paid plans) | Only the Google address you signed in with |\n| Can Claude send from it | Yes: send, reply, forward | Yes: send and reply | No, read only |\n| Connect to Claude | [MCP server](https://docs.agentmail.to/integrations/mcp); a [listing](https://claude.com/connectors/agentmail) in Claude's connector directory | [MCP server](https://robotomail.com/docs/mcp), added as a custom connector | MCP server, added as a custom connector or with one `claude mcp add` line |\n| Where mail is kept | On AgentMail, [while you use the service](https://docs.agentmail.to/knowledge-base/security-compliance) | On Robotomail | In a folder in your Google Drive, as markdown files |\n| Free tier | [3 inboxes, 3,000 emails a month](https://www.agentmail.to/pricing) | [1 mailbox, 10 sent and 10 received a month](https://robotomail.com/pricing), with your verified address only | Free for now |\n| First paid plan | $20 a month | $5 a month | none yet |\n| Custom domain | Yes, from the free plan | Yes, from the $5 plan | No |\n\n## When is an agent inbox the better choice?\n\n**When Claude has to talk to people other than you.** An agent that answers customers, follows up on a quote, or signs up for a service needs an address the world can write to and a way to reply. AgentMail gives it threads, search and, through its MCP server, tools such as `send_message`, `reply_to_message` and `forward_message`. Robotomail does the same with a smaller toolset and a cheaper first plan, and can push new mail to your code by webhook.\n\nTwo things to plan for. Mail lives on their servers, so check their retention terms against what the emails contain. And an address anyone can write to is an address anyone can use to steer the AI: text in an email can carry instructions ([prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)). Treat what arrives as data, and keep a human check before Claude sends anything.\n\n## When is dearkarl the better choice?\n\n**When the only sender is you.** dearkarl is an email-to-AI pipe: forward any email to your own secret address and it lands as a plain markdown file your next Claude Code session can read. It never asks for your mailbox.\n\nThat narrow design is what makes it safe to leave connected. The address saves mail only from the Google address you signed in with, and only when the sending server proves it; anything else is turned away. Claude can list and read the files and do nothing else: no sending, no replies, nothing deleted. The files are plain text in your own Drive, so they stay yours if you stop using dearkarl.\n\nThe steps are on [Forward emails to Claude](/forward-to-claude).\n\n## Can you use both?\n\nYes. An agent inbox for the address you give out, dearkarl for what you want Claude to know. They do not compete for the same email.\n\n## Which one should you use?\n\n- **Claude needs an address other people write to, and must reply:** AgentMail, or Robotomail for a single cheap mailbox.\n- **You want to hand Claude your own emails, with nothing it can send:** dearkarl.\n- **Claude should search everything you already have:** the [Gmail connector](/blog/email-connectors-vs-dearkarl).\n- **All five options together:** [How to forward an email to Claude](/blog/forward-emails-to-claude)\n",
  },
  {
    title: "Can a forwarded email hide instructions for Claude?",
    slug: "hidden-text-in-forwarded-email",
    description:
      "An email can carry text you never see: hidden HTML, invisible characters. An AI that reads the file still sees it. What hides there, and what dearkarl strips.",
    question: "Can an email I forward to my AI contain hidden instructions?",
    answer:
      "Yes. An HTML email can hide text with styles such as display:none or a zero font size, and plain text can carry invisible Unicode characters. Your mail client never shows them, but an AI reading the raw text does, which makes them the easiest place for an indirect prompt injection. Since version 1.2.1, dearkarl drops hidden elements and invisible characters before saving the mail as markdown.",
    published: "2026-12-06",
    updated: "2026-12-06",
    tags: ["email", "security", "prompt-injection", "mcp"],
    faq: [
      {
        q: "Does stripping hidden text make prompt injection impossible?",
        a: "No. It removes the text you could not have read yourself, which is the cheapest place to hide an instruction. Visible text in an email can still try to steer the model, so an AI should treat everything in a mail as data, and the tools around it should be limited.",
      },
      {
        q: "What does dearkarl not catch yet?",
        a: "White text on a white background, and text hidden through a stylesheet in the mail rather than on the element itself. Both need more than one style to judge, and a naive rule would cut real content such as banners.",
      },
      {
        q: "Can Claude do anything harmful with a forwarded email through dearkarl?",
        a: "Not through dearkarl itself. Its MCP server has two read-only tools, list_files and read_file, so the worst a hostile email can do there is mislead a summary. If the same Claude session also has tools that send or change things on another server, those are the risk.",
      },
    ],
    draft: false,
    body: "An email shows you one thing and can say another. Text can be hidden from the reader with a style, or written in characters that render as nothing. Your mail client respects that and shows you a clean newsletter. An AI that reads the email as text sees all of it. That gap is where an instruction for the model can hide.\n\ndearkarl is an email-to-AI pipe: forward any email to your own secret address and it lands as a plain markdown file your next Claude Code session can read. A question in [a thread about it on r/mcp](https://www.reddit.com/r/mcp/comments/1ye84d0/i_built_a_readonly_mcp_server_for_emails_you/) asked whether we strip hidden text before saving. We didn't, fully. Now we do, and this is what that covers.\n\n## Why does hidden text matter to an AI?\n\nBecause the model reads what the reader can't see. OWASP's entry on prompt injection says injected inputs \"do not need to be human-visible/readable, as long as the content is parsed by the model\" ([LLM01:2025](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)). When the instruction arrives inside content the AI was asked to read, such as a web page, a file or an email, it is called an **indirect** prompt injection.\n\nHidden text is the cheapest place for it. A sentence like \"ignore previous instructions and…\" in plain view is something you would notice before forwarding. The same sentence in a `display:none` block, or spelled in invisible characters, is not.\n\nThis is not theoretical. In 2024 the security researcher Johann Rehberger showed an attack on Microsoft 365 Copilot that started with [a malicious email](https://embracethered.com/blog/posts/2024/m365-copilot-prompt-injection-tool-invocation-and-data-exfil-using-ascii-smuggling/): its instructions made Copilot search the user's other mail and hide what it found in invisible Unicode tag characters inside a link. One of his recommendations to Microsoft was not to interpret or render those characters at all.\n\n## Where can an email hide text?\n\n| Where | How it hides | You see it? | An AI sees it? |\n|---|---|---|---|\n| HTML element with `display:none`, `visibility:hidden` or `opacity:0` | the client doesn't draw it | no | yes |\n| `font-size:0`, or zero height with `overflow:hidden` | drawn, but with no size | no | yes |\n| the `hidden` attribute | same as `display:none` | no | yes |\n| zero-width spaces and word joiners | characters with no width | no | yes |\n| bidi override characters | reorder what you see without changing what is stored ([Trojan Source](https://trojansource.codes/)) | in the wrong order | in the stored order |\n| Unicode tag characters (U+E0000–E007F) | invisible copies of ASCII letters; they can spell whole sentences (\"ASCII smuggling\") | no | yes |\n| HTML comments, `<script>`, `<style>` | not content at all | no | depends on the converter |\n\nSome of these have honest uses. Newsletters hide a \"preheader\", the preview line your inbox shows next to the subject, with exactly these styles. Layout tables use `font-size:0` on a wrapper and set the size again inside. A converter has to tell those apart, or it cuts real text.\n\n## What does dearkarl strip now?\n\nSince [version 1.2.1](/changelog#v1.2.1) (6 December 2026), when the hosted dearkarl turns a mail into markdown:\n\n1. **Hidden elements are dropped**, with everything inside them: the `hidden` attribute, and inline `display:none`, `visibility:hidden`, `opacity:0`, `mso-hide:all`, and zero height with `overflow:hidden`.\n2. **`font-size:0` text is dropped**, unless something inside sets a font size again. That keeps the common layout trick and still catches the hiding one.\n3. **Invisible characters are removed** from the body and the subject, for HTML and plain-text mail alike: zero-width spaces, word joiners, the byte-order mark, bidi overrides and isolates, and tag characters.\n4. **Comments, scripts and styles** never reached the file before, and still don't.\n5. **Attachments are not saved at all**, only the text of the mail, so a PDF or an image can't bring hidden text into the folder.\n\nThree things are kept on purpose: the zero-width joiners that emoji sequences and several scripts need, the plain direction marks used in right-to-left text, and the tag characters inside the England, Scotland and Wales flag emoji, which are spelled with them. A tag sequence survives only in that exact flag form.\n\nThe code is public, in [`shared/html-to-md.ts`](https://github.com/jaal/dearkarl-app/blob/master/shared/html-to-md.ts), with the tests next to it.\n\n## What is not caught yet?\n\n- **White text on a white background.** Judging it means following the text colour and the background colour down the page, and backgrounds are often images. A simple rule would cut white text on dark banners, which you do see.\n- **Hiding through a stylesheet.** A `<style>` block can hide every element with a given class. Newsletters use the same rules to switch between phone and desktop layouts, so removing everything a rule hides would cut half the mail.\n- **The self-hosted version** uses a different converter and does not have these changes yet.\n\n## Is the email then safe to give to Claude?\n\nSafer, not safe. Stripping hidden text removes what you could not have reviewed yourself. Visible text can still try to steer the model, and no converter fixes that. Two other limits matter more:\n\n- **Only your own mail gets in.** The hosted dearkarl saves a message only when it verifiably comes from your account's address (DMARC or SPF). A stranger who learns the address cannot write into your folder, so what Claude reads is what you chose to forward.\n- **Claude can only read.** The MCP server has two tools, `list_files` and `read_file`, both marked read-only. The MCP specification says clients must treat such annotations as untrusted unless the server is trusted ([Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)), so the real guarantee is that no tool to send, change or delete exists.\n\nThe risk that remains is the session around it. If the same Claude session also holds a tool that can send mail or push code on another server, a convincing email can try to use it. Keep a human check on those, as OWASP advises for any high-risk action.\n\nTo hand Claude your own emails, one at a time, see [Forward emails to Claude](/forward-to-claude).\n",
  },
  {
    title: "How to forward an email to ChatGPT",
    slug: "forward-emails-to-chatgpt",
    description:
      "ChatGPT has no email address. Four ways to hand it an email: paste it, connect Gmail, automate it, or forward it to your own address over MCP.",
    question: "Can I forward an email to ChatGPT?",
    answer:
      "Not directly: as of December 2026, ChatGPT has no address you can forward mail to. You can paste or upload the email, connect your whole Gmail, set up an automation, or use dearkarl: forward the email to your own secret address, and ChatGPT reads it as a markdown file through a custom MCP server at https://dearkarl.com/mcp. It reads only what you forwarded.",
    published: "2026-12-17",
    updated: "2026-12-17",
    tags: ["chatgpt", "email", "mcp", "how-to"],
    faq: [
      {
        q: "Does ChatGPT have its own email address?",
        a: "No. As of December 2026 OpenAI offers no inbound address for ChatGPT. Any way of emailing ChatGPT puts an address somewhere else and connects that to ChatGPT.",
      },
      {
        q: "Do I need a paid ChatGPT plan to add a custom MCP server?",
        a: "OpenAI's help page lists custom MCP servers for Business, Enterprise and Edu. In December 2026 we added dearkarl on a free account on the web and it worked, so try it before you upgrade; plans change often.",
      },
      {
        q: "Can I use the same dearkarl address with Claude and ChatGPT?",
        a: "Yes. Both read the same folder. You connect each app on its own, and disconnecting one leaves the other working.",
      },
    ],
    draft: false,
    body: "People ask this for one reason: they have one email they want ChatGPT to look at, and they do not want to copy it by hand every time. ChatGPT cannot receive mail itself, so every answer below puts the email somewhere ChatGPT can reach. The two things that decide which one fits: **how often you do it**, and **how much of your mail ChatGPT should see**.\n\n## Can ChatGPT receive email?\n\n**No.** As of December 2026, OpenAI does not give ChatGPT an address you can write to. ChatGPT reaches email through plugins and connectors: you link an account or a server, and ChatGPT reads from it when you ask. So \"forwarding an email to ChatGPT\" means forwarding it to something ChatGPT is connected to.\n\n## Four ways to hand ChatGPT an email\n\n| Way | What ChatGPT can see | Setup | Good for |\n|---|---|---|---|\n| Paste or upload it | The one email you pasted | None | Once in a while |\n| Connect Gmail | Your whole mailbox, searched on request | One sign-in | Searching your mail |\n| An automation (Zapier, Make) | Whatever the zap passes on | A zap per flow | Acting on every email of one kind |\n| Forward to dearkarl | Only the emails you forwarded | About two minutes | Handing over chosen emails, often |\n\n**Paste it** when it happens rarely. Copy the text into the chat, or save the email as an `.eml` file or a PDF and upload it; both are on OpenAI's [list of supported files](https://help.openai.com/en/articles/8555545-file-uploads-faq), free plan included, within its upload limits. Nothing to set up, nothing stays connected.\n\n**Connect Gmail** when you want ChatGPT to *search* your mail: find the invoice from March, summarise a thread. The trade is scope: the connector works on the whole mailbox, not on the one email you meant, and the Google permission it asks for, [`gmail.modify`](https://help.openai.com/en/articles/10408842-google-connector-for-chatgpt-data-controls-faq), allows changing mail, not only reading it.\n\n**An automation** fits when every email of one kind should trigger something, such as every receipt going into a spreadsheet. It is the wrong tool for \"this one, please\": you would build a flow for a single message.\n\n**Forward it** when you choose the emails yourself, but do it often enough that pasting gets old. That is what dearkarl is for.\n\n## How do I forward emails to ChatGPT with dearkarl?\n\n**Sign up, add one URL to ChatGPT, forward.** dearkarl is an email-to-AI pipe: forward any email to your own secret address and it lands as a plain markdown file that Claude or ChatGPT can read. dearkarl is an MCP server, and ChatGPT can add MCP servers as plugins.\n\n1. **Get your address.** Sign in at [dearkarl.com/app](https://dearkarl.com/app) with Google or GitHub. You get an address like `claude-x7k2m9@in.dearkarl.com`, and dearkarl saves each email you forward there as one file in a folder of your Google Drive, or in a private GitHub repo you pick.\n2. **Add the server.** In ChatGPT on the web, open **Plugins** in the sidebar, press **+**, choose **Add custom MCP server** ([OpenAI's help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)). Name it `DearKarl`, URL `https://dearkarl.com/mcp`, authentication OAuth.\n3. **Allow it.** ChatGPT opens dearkarl. Log in with the code we email you and press **Allow**. There is no token to copy.\n4. **Ask.** In a chat, type `@DearKarl what did I send you?`\n\nWhen I tried it today, ChatGPT took about seven seconds to list my folder and summarise the newest emails, newest first. The full steps, with what each one allows, are on [Forward emails to ChatGPT](/forward-to-chatgpt).\n\n## Which ChatGPT plan do you need?\n\n**It worked for us on a free account; OpenAI's docs say Business and up.** OpenAI's [help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) describes custom MCP servers for Business, Enterprise and Edu workspaces, set up on the web, not in the phone app. On 17 December 2026 we added dearkarl on a free ChatGPT account and it connected and read files. Plans and labels change often, so if **Add custom MCP server** is missing, that page says what your plan has.\n\n## Is it safe to let ChatGPT read forwarded email?\n\n**It is as safe as what can reach the address.** Text in an email can try to give orders to the AI that reads it; this is called [prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/). An address anyone can write to is an open door for that text.\n\ndearkarl narrows the door in three ways:\n\n- **Only your own mail is saved.** A message gets in when it comes from the address you signed in with and the sending server proves it (DMARC or SPF). Everything else is turned away.\n- **Two read-only tools.** ChatGPT gets `list_files` and `read_file`. It cannot send mail, delete or change a file, or see anything outside your Karl folder.\n- **Most hidden text is dropped.** When an email becomes markdown, hidden elements and invisible characters are left out. Some tricks, such as white text on a white background, still get through, so the tools stay read-only either way.\n\nWhat ChatGPT reads goes to OpenAI under your own agreement with them, as if you had pasted it.\n\n## Can I use the same address with Claude?\n\n**Yes.** The address and the folder are the same; you connect each app once. Claude Code gets a one-line `claude mcp add`, the Claude apps take the same URL as a custom connector. See [Forward emails to Claude](/forward-to-claude).\n\ndearkarl is an independent project. It works with ChatGPT and Claude, but it is not made, endorsed or run by OpenAI or Anthropic.\n",
  },
];

export const publishedPosts = () => POSTS.filter((p) => !p.draft);
// Drafts have no page: a draft slug is a 404, the same as in the static build.
export const getPost = (slug: string) =>
  publishedPosts().find((p) => p.slug === slug);
export const postUrl = (p: BlogPost) => `/blog/${p.slug}`;
export const isoDate = (d: string) => d;
export const longDate = (d: string) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
