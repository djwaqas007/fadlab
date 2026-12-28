/**
 * FadLab — per-tool landing page generator (run locally, NOT a build step
 * for hosting: the generated .html files are committed to the repo and
 * served as-is by Vercel cleanUrls at /<slug>).
 *
 *   node generate-tool-pages.js
 *
 * Reads the tool list below (kept in sync with TOOLS + TOOL_PAGES in
 * app.js — the script cross-checks both and fails loudly on a mismatch),
 * writes one static SEO page per tool (<slug>.html) and regenerates
 * sitemap.xml with the homepage + every tool page.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = __dirname;
const SITE = "https://fadlab.vip";

/* Shared FAQ entries appended to every page (after the tool-specific ones). */
const SHARED_FAQS = [
  { q: "Is it free to try?", a: "Yes. Every new visitor gets 3 free creations — no sign-up and no card needed. Free results carry a small FadLab watermark and are web-resolution." },
  { q: "How much does HD cost?", a: "A single HD unlock (no watermark, full resolution) is $2.99. A 20-credits pack is $7.99 and Pro — unlimited unlocks for 30 days — is $9.99. Payments are handled securely by PayPal." },
  { q: "What happens to my photo?", a: "Your photo is sent to the AI engine only to create your result. Nothing is posted publicly, and there is no account system — your creations live in your browser session." }
];

/* One entry per tool. `photos`: "one" | "two" | "text" drives the
   how-it-works wording. `examples` are idea cards (styles/uses), never
   fake result photos. */
const PAGES = [
  { id: "pro-headshot", slug: "ai-pro-headshot", emoji: "💼", name: "AI Pro Headshot", photos: "one",
    title: "AI Pro Headshot Generator — Studio Headshot From a Selfie | FadLab",
    desc: "Turn one selfie into a professional studio headshot for LinkedIn, your CV or your company profile. Free to try, HD unlock from $2.99. No sign-up.",
    lede: "A studio-quality corporate headshot — from a single selfie, in about 30 seconds.",
    about: "Photographers charge $100+ and a full session for what AI now does from your phone. FadLab's AI Pro Headshot restyles your selfie with a neutral studio backdrop, professional lighting and smart business attire, while keeping your face recognisably you. It is the fastest way to refresh a LinkedIn profile, a CV, a company directory photo or a speaker bio.",
    examples: [
      { emoji: "💼", t: "LinkedIn refresh", d: "Replace the cropped party photo with a clean, confident profile headshot." },
      { emoji: "📄", t: "CV & job applications", d: "A polished first impression for recruiters — before they read a single word." },
      { emoji: "🏢", t: "Team pages", d: "Give a whole team a consistent studio look without booking a photographer." } ],
    faqs: [
      { q: "Will it still look like me?", a: "Yes — the tool is built to keep your face recognisable and true to you. It changes the setting, lighting and outfit, not your identity." },
      { q: "What photo works best?", a: "A clear, front-facing selfie with good light and no sunglasses. One person only, face unobstructed." } ] },
  { id: "action-figure", slug: "ai-action-figure", emoji: "🦸", name: "AI Action Figure", photos: "one",
    title: "AI Action Figure Generator — You as a Collectible Toy | FadLab",
    desc: "The viral AI action figure trend: turn your photo into a premium collectible action figure in retail packaging. Free to try on FadLab.",
    lede: "The viral trend, done properly: you as a premium collectible action figure, boxed and shelf-ready.",
    about: "The action-figure-in-a-box trend took over every feed for a reason — it is instantly shareable. Upload one photo and FadLab renders you as a detailed collectible figure inside retail toy packaging, with studio product lighting and your face kept recognisable. Perfect for profile pictures, gifts and pure bragging rights.",
    examples: [
      { emoji: "🎁", t: "Gift for a friend", d: "Box up your best friend as a limited-edition figure and send it to the group chat." },
      { emoji: "🖼️", t: "Profile picture", d: "A toy-box avatar that stands out in every comment section." },
      { emoji: "👨‍👩‍👧", t: "Family set", d: "Make one for each family member and line the whole shelf up." } ],
    faqs: [
      { q: "Do I need a special photo?", a: "No — any clear photo of one person works. Full-body shots give the most figure-like results, but headshots work too." },
      { q: "Can I make figures of other people?", a: "Yes, any photo you have the right to use. Friends and family figures make great surprise gifts." } ] },
  { id: "hug-younger-self", slug: "hug-my-younger-self", emoji: "🤗", name: "Hug My Younger Self", photos: "two",
    title: "Hug My Younger Self — AI Photo of You Hugging Child You | FadLab",
    desc: "Upload a photo of you today and one of you as a child — AI creates a warm polaroid of you hugging your younger self. The viral trend, free to try.",
    lede: "You today, hugging you as a kid. The photo that makes everyone a little emotional.",
    about: "Some trends are just fun; this one lands in the heart. Hug My Younger Self combines a current photo of you with a childhood photo and creates a warm, nostalgic polaroid-style image of the two of you hugging — the same person at two ages. It needs two photos: you now, and you then.",
    examples: [
      { emoji: "🎂", t: "Birthday posts", d: "A then-and-now hug is the birthday post your followers will actually stop for." },
      { emoji: "👨‍👧", t: "For parents", d: "Make one for your mum or dad with their own childhood photo." },
      { emoji: "🖨️", t: "Print it", d: "Unlock HD and print the polaroid-style result for a frame or album." } ],
    faqs: [
      { q: "Which two photos do I need?", a: "One clear photo of you as an adult today, and one photo of you as a child. Both faces should be visible and unobstructed." },
      { q: "My childhood photo is old and faded — will it work?", a: "Usually yes. Slight fading is fine; if the photo is very damaged, try FadLab's Restore Old Photo tool on it first." } ] },
  { id: "future-baby", slug: "ai-baby-generator", emoji: "👶", name: "AI Baby Generator", photos: "two",
    title: "AI Baby Generator — What Will Your Baby Look Like? | FadLab",
    desc: "Upload photos of both parents and AI shows you a photorealistic portrait of your future baby. Free to try, results in about 30 seconds.",
    lede: "Two photos in — a photorealistic portrait of your future baby out.",
    about: "Every couple wonders. The AI Baby Generator blends both parents' features and skin tones into a cute, photorealistic newborn portrait, softly lit like a studio baby shoot. Upload one clear photo of each parent and meet the little one — for fun, for baby showers, and for the family group chat.",
    examples: [
      { emoji: "💑", t: "Couples", d: "Settle the debate: your eyes or theirs? Find out in 30 seconds." },
      { emoji: "🎉", t: "Baby showers", d: "A future-baby reveal is the party game nobody forgets." },
      { emoji: "📱", t: "Share the result", d: "Post it and watch the 'he has your nose!' comments roll in." } ],
    faqs: [
      { q: "Is the result a real prediction?", a: "No — it is an artistic AI interpretation for fun. Real genetics are far more surprising." },
      { q: "What photos work best?", a: "Clear, front-facing photos of each parent, one person per photo, with no sunglasses or heavy filters." } ] },
  { id: "yearbook-90s", slug: "90s-yearbook-ai", emoji: "🎓", name: "90s Yearbook", photos: "one",
    title: "90s Yearbook AI — Your Retro School Photo Portrait | FadLab",
    desc: "Turn your selfie into a 1990s school yearbook portrait: laser backdrop, period hair and outfit, faded film look. Free to try on FadLab.",
    lede: "Laser backdrop. Period hair. Faded film. Your 1990s yearbook portrait, recreated.",
    about: "The 90s yearbook AI trend nails a very specific nostalgia: the mottled blue-grey laser backdrop, the denim and plaid, the soft studio light. Upload a selfie and FadLab rebuilds you as a student from the class of '95 — close enough to make your family ask when you studied abroad.",
    examples: [
      { emoji: "📚", t: "Throwback posts", d: "Side-by-side with your real yearbook photo for maximum effect." },
      { emoji: "🎉", t: "90s parties", d: "Generate the whole guest list as yearbook portraits for the invite." },
      { emoji: "👩‍🎤", t: "Try the era", d: "See yourself with period hair you never dared to wear." } ],
    faqs: [
      { q: "Will it change my face?", a: "Your face stays recognisable — the era styling (hair, outfit, backdrop, film look) is what changes." },
      { q: "Can I do a group of friends?", a: "Make one portrait per person, then line them up like a real yearbook page." } ] },
  { id: "pixar-me", slug: "pixar-me", emoji: "🌟", name: "Pixar Me", photos: "one",
    title: "Pixar Me — Turn Your Photo Into a 3D Animation Character | FadLab",
    desc: "See yourself as a big-screen 3D animation star. Upload one photo and get a Pixar-style character portrait in seconds. Free to try.",
    lede: "Big expressive eyes, warm cinematic light — you, as a 3D animation star.",
    about: "Pixar Me restyles your photo into a polished 3D animated-film character portrait: smooth stylised rendering, expressive features and a playful colourful background, while keeping you recognisable as the same person. It is one of the most-shared styles on FadLab — and an instant profile-picture upgrade.",
    examples: [
      { emoji: "🖼️", t: "Profile pictures", d: "An animated avatar that still looks unmistakably like you." },
      { emoji: "👧", t: "Kids love it", d: "Turn the family into a cast of animation characters." },
      { emoji: "🎬", t: "Poster energy", d: "Pair it with Movie Poster for a full animated-film look." } ],
    faqs: [
      { q: "Does it work on kids and pets?", a: "Kids yes — any clear photo of one person. For pets, try the Pet Portrait tool for a painted royal style." },
      { q: "How long does it take?", a: "Usually under a minute from upload to result." } ] },
  { id: "old-money", slug: "old-money-portrait", emoji: "💎", name: "Old Money Portrait", photos: "one",
    title: "Old Money Portrait — Quiet Luxury AI Portrait Maker | FadLab",
    desc: "The old money aesthetic: classic tailoring, manor-house light, understated luxury. Turn one photo into a timeless elegant portrait. Free to try.",
    lede: "Quiet luxury. Timeless, elegant, expensive-looking you.",
    about: "The old money aesthetic is all restraint: classic tailored neutrals, a wood-panelled library or countryside manor, soft natural light, nothing loud. FadLab's Old Money Portrait restyles your photo into that world while keeping your face true — the portrait equivalent of a whispered bank balance.",
    examples: [
      { emoji: "🖼️", t: "Statement portrait", d: "A portrait that looks inherited rather than generated." },
      { emoji: "💼", t: "Executive presence", d: "For founders and professionals who prefer classic over flashy." },
      { emoji: "🎁", t: "Classy gift", d: "Parents and grandparents look extraordinary in this style." } ],
    faqs: [
      { q: "What should I wear in my photo?", a: "Anything — the AI restyles your outfit into classic tailored neutrals as part of the portrait." },
      { q: "Is this the same as the Pro Headshot?", a: "No. The headshot is a modern studio photo for work; Old Money is an artistic, timeless portrait style." } ] },
  { id: "magazine-cover", slug: "ai-magazine-cover", emoji: "📰", name: "Magazine Cover Star", photos: "one",
    title: "AI Magazine Cover Maker — Be the Cover Star | FadLab",
    desc: "Put yourself on the cover of a glossy lifestyle magazine: glamour lighting, star composition, cover-star energy. Free to try on FadLab.",
    lede: "Cover star energy — glamour shot, your name in lights.",
    about: "Magazine Cover Star shoots you like a celebrity cover session: glamorous studio lighting, a stylish outfit and a bold cover composition with clean space at the top for the masthead. Upload one photo and take the cover — no agent, no photoshoot, no newsstand required.",
    examples: [
      { emoji: "🎂", t: "Birthday covers", d: "A cover-star portrait is a birthday post with headline energy." },
      { emoji: "🏆", t: "Celebrate a win", d: "New job, graduation, marathon — mark it like a cover story." },
      { emoji: "📸", t: "Creator branding", d: "A cover-style portrait for channel art and media kits." } ],
    faqs: [
      { q: "Does the cover include magazine text?", a: "The AI composes the shot with clean space for a masthead; add your own headline text afterwards in any editor for a personalised cover." },
      { q: "What photo should I upload?", a: "A clear photo with your face well lit. Half-body shots compose especially well as covers." } ] },
  { id: "mini-me", slug: "mini-me", emoji: "🤏", name: "Mini-Me", photos: "one",
    title: "Mini-Me — A Tiny Chibi You on Your Shoulder | FadLab",
    desc: "A photorealistic photo of you with a tiny chibi version of yourself sitting on your shoulder. Silly, shareable, free to try on FadLab.",
    lede: "A tiny chibi you, sitting on your own shoulder, judging your life choices.",
    about: "Mini-Me creates a fun photorealistic scene: you, smiling at a tiny big-headed chibi version of yourself perched on your shoulder — same face, same outfit, pocket size. It is the kind of image people screenshot, send to friends and set as a lock screen.",
    examples: [
      { emoji: "📱", t: "Lock screens", d: "A tiny you watching over your phone, all day." },
      { emoji: "😂", t: "Group-chat gold", d: "Make one for every friend and start the mini collection." },
      { emoji: "🎁", t: "Novelty gifts", d: "Print it small. Obviously." } ],
    faqs: [
      { q: "Does the mini version wear my outfit?", a: "Yes — the chibi mini-me copies your face and outfit from the same photo." },
      { q: "Which photos work best?", a: "Photos where your shoulder and upper body are visible give the mini-me somewhere to sit." } ] },
  { id: "thumbnail-maker", slug: "ai-thumbnail-maker", emoji: "🖼️", name: "AI Thumbnail Maker", photos: "one",
    title: "AI Thumbnail Maker — YouTube Thumbnails With Your Exact Title | FadLab",
    desc: "Turn your photo into a bold YouTube thumbnail scene and get your title drawn on exactly as typed — never garbled by AI. 4 styles. Free to try.",
    lede: "A click-magnet YouTube thumbnail — with your title spelled exactly right.",
    about: "Most AI image tools garble text. FadLab's Thumbnail Maker never asks the AI to write: it generates a dramatic thumbnail scene from your photo (shocked, gaming, money or vlog styles), then composites your exact title onto the image in the browser — heavy type, thick stroke, always spelled the way you typed it. Output is true 16:9, ready to upload.",
    examples: [
      { emoji: "😱", t: "Shocked / Excited", d: "Wide eyes, explosive background — the classic high-CTR reaction face." },
      { emoji: "🎮", t: "Gaming", d: "Neon RGB gaming-room energy for gameplay and streaming channels." },
      { emoji: "💰", t: "Business / Money", d: "Skyline, rising charts, gold accents for finance and hustle content." } ],
    faqs: [
      { q: "Why is the title added separately?", a: "Image AI is notoriously bad at spelling. Compositing your typed title in the browser guarantees it is letter-perfect." },
      { q: "What size is the result?", a: "Thumbnails render at 1280×720 HD when unlocked (720×405 on the free tier) — native YouTube thumbnail size." } ] },
  { id: "hug-video", slug: "ai-hug-video", emoji: "🎬", name: "AI Hug Video", photos: "one",
    title: "AI Hug Video — Animate Your Photo Into a Warm Hug | FadLab",
    desc: "Your photo comes alive: the people in it turn and share a warm, natural hug in a short AI video. Free at 480p, HD 720p unlock. Try it on FadLab.",
    lede: "Your photo, in motion: a warm, real hug between the people in it.",
    about: "AI Hug Video animates a still photo into a short clip where the people turn toward each other and share a natural hug, with gentle realistic motion and a soft camera move. Use a photo that already includes both people — the video brings that exact moment to life. Free renders are 480p; unlock to re-render in 720p HD.",
    examples: [
      { emoji: "👨‍👩‍👧", t: "Family moments", d: "Animate a family photo into a hug and send it to the family chat." },
      { emoji: "💌", t: "Long-distance love", d: "A moving hug travels better than a text message." },
      { emoji: "🎂", t: "Birthday surprises", d: "Turn a favourite photo into a birthday hug video." } ],
    faqs: [
      { q: "What photo should I use?", a: "One photo that already includes both people, with faces visible. The video animates that photo as it is." },
      { q: "How long does a video take?", a: "Video generation takes a few minutes — longer than images. Keep the page open while it renders." },
      { q: "What is the difference between free and HD?", a: "Free videos render at 480p. The HD unlock re-renders the same clip at 720p for a sharper result." } ] },
  { id: "baby-dance", slug: "ai-baby-dance-video", emoji: "💃", name: "AI Baby Dance Video", photos: "one",
    title: "AI Baby Dance Video — Your Baby Photo, Dancing | FadLab",
    desc: "Animate your baby's photo into a happy dancing video: bouncing, waving arms and giggles. Maximum cute, maximum shares. Free at 480p on FadLab.",
    lede: "Your baby photo, dancing. Maximum cute, maximum shares.",
    about: "AI Baby Dance Video takes a photo of your baby and animates it into a joyful little dance — gentle bouncing, waving arms and giggles, with a soft camera move. It is five seconds of pure share-bait for grandparents, family chats and every social feed you own.",
    examples: [
      { emoji: "👵", t: "Grandparent fuel", d: "The single most effective message you can send your parents this week." },
      { emoji: "🎉", t: "Milestone posts", d: "First birthday? Animate the cake photo into a celebration dance." },
      { emoji: "📱", t: "Reels & Shorts", d: "Vertical-friendly clips that slot straight into your feeds." } ],
    faqs: [
      { q: "Which photo works best?", a: "A clear photo of your baby facing the camera, ideally full or half body so there is room to dance." },
      { q: "How long does it take?", a: "A few minutes — video rendering is slower than images. The result is a 5-second MP4." } ] },
  { id: "ai-voice", slug: "ai-voice-generator", emoji: "🎙️", name: "AI Voice (Text to Audio)", photos: "text",
    title: "AI Voice Generator — Text to Speech With Natural Voices | FadLab",
    desc: "Type it, hear it spoken: natural AI text-to-speech in 4 voices, with MP3 download. Free up to 500 characters, up to 5,000 with credits. No sign-up.",
    lede: "Type it — hear it spoken in a natural AI voice. MP3 download included.",
    about: "AI Voice turns any text into natural-sounding speech in four voices — wise woman, deep man, calm woman, casual guy — at three speeds, and gives you an MP3 to keep. Creators use it for Shorts and reel voiceovers, narration, announcements and messages they would rather not record themselves.",
    examples: [
      { emoji: "🎬", t: "Video voiceovers", d: "Narrate Shorts, reels and explainers without recording your own voice." },
      { emoji: "📢", t: "Announcements", d: "Turn written notices into clear spoken audio in seconds." },
      { emoji: "🎧", t: "Listen to text", d: "Paste an article or notes and listen instead of reading." } ],
    faqs: [
      { q: "How much text is free?", a: "Up to 500 characters per creation is free. Credits or Pro unlock up to 5,000 characters per creation." },
      { q: "Can I use the audio in my videos?", a: "Yes — download the MP3 and use it in your own content." },
      { q: "Which languages work?", a: "English works best. Other languages are supported by the voice engine with varying quality — try a short test first." } ] },
  { id: "anime-hero", slug: "anime-hero", emoji: "⚔️", name: "Anime Hero", photos: "one",
    title: "Anime Hero — Turn Your Photo Into an Anime Protagonist | FadLab",
    desc: "Reimagine yourself as a shonen anime hero: dynamic pose, energy aura, cinematic film-still look. Free to try on FadLab.",
    lede: "Your anime protagonist era starts now.",
    about: "Anime Hero redraws your photo as a shonen anime film still — dynamic pose, dramatic energy aura, cinematic colour — while keeping your face recognisable as the same character. Every anime fan has wondered what their arc would look like; this is the poster for it.",
    examples: [
      { emoji: "🖼️", t: "Anime avatars", d: "A protagonist-grade profile picture for Discord, X and gaming profiles." },
      { emoji: "🎌", t: "Cosplay previews", d: "See the anime version before committing to the costume." },
      { emoji: "👥", t: "Squad posters", d: "Convert your whole friend group into a series cast." } ],
    faqs: [
      { q: "Will it still look like me?", a: "Yes — it is a stylised redrawing that keeps your face recognisable, not a random character." },
      { q: "Can I pick the anime style?", a: "The tool targets a cinematic shonen film-still look. For a softer 3D look, try Pixar Me or Cartoon Me." } ] },
  { id: "cartoon-me", slug: "cartoon-me", emoji: "🎨", name: "Cartoon Me", photos: "one",
    title: "Cartoon Me — Turn Your Photo Into a 3D Cartoon Character | FadLab",
    desc: "A polished big-screen cartoon version of you from one photo: expressive, softly lit, unmistakably you. Free to try on FadLab.",
    lede: "A big-screen cartoon version of you — expressive, polished, unmistakably you.",
    about: "Cartoon Me converts your photo into a polished 3D animated-film character with soft studio lighting and expressive features. It sits between a photo and an illustration: friendly enough for family avatars, polished enough for creator branding.",
    examples: [
      { emoji: "👨‍👩‍👧", t: "Family avatars", d: "One consistent cartoon style for the whole family's profiles." },
      { emoji: "🎥", t: "Creator branding", d: "A friendly illustrated face for channels and streams." },
      { emoji: "🎁", t: "Fun gifts", d: "Cartoon portraits print beautifully on mugs and cards." } ],
    faqs: [
      { q: "How is this different from Pixar Me?", a: "Both are 3D cartoon styles; Pixar Me leans bigger-eyed and more playful, Cartoon Me is a touch more grounded. Try both free and keep your favourite." },
      { q: "Does it work for kids?", a: "Yes — clear photos of kids cartoonise beautifully." } ] },
  { id: "chibi-avatar", slug: "chibi-avatar-maker", emoji: "🧸", name: "Chibi Avatar", photos: "one",
    title: "Chibi Avatar Maker — Impossibly Cute Mini You | FadLab",
    desc: "Turn your photo into an adorable chibi avatar sticker: big head, tiny body, pastel background. Free to try on FadLab.",
    lede: "Impossibly cute. Unmistakably you.",
    about: "Chibi Avatar shrinks you into an adorable sticker-style character — big head, tiny body, pastel background — while keeping your face recognisable. Chibi avatars are the unofficial currency of Discord servers, gaming profiles and sticker packs.",
    examples: [
      { emoji: "💬", t: "Sticker packs", d: "Start a personal sticker set with your own chibi face." },
      { emoji: "🎮", t: "Gaming profiles", d: "A cute avatar that still reads as you at tiny sizes." },
      { emoji: "📱", t: "Social avatars", d: "Stand out in feeds full of ordinary selfies." } ],
    faqs: [
      { q: "What background does it use?", a: "A soft pastel backdrop that makes the character pop as a sticker or avatar." },
      { q: "Can I make chibis of my friends?", a: "Yes — one photo per person. Collect the whole squad." } ] },
  { id: "movie-poster", slug: "ai-movie-poster", emoji: "🎬", name: "Movie Poster", photos: "one",
    title: "AI Movie Poster Maker — Star in Your Own Blockbuster | FadLab",
    desc: "Put yourself on an epic Hollywood movie poster as the lead star: dramatic lighting, blockbuster composition. Free to try on FadLab.",
    lede: "Your name above the title. Opening weekend.",
    about: "Movie Poster casts you as the lead of an epic blockbuster: dramatic lighting, a heroic composition and the scale of a cinema one-sheet. Upload a photo and take top billing — the closest thing to a premiere without the premiere.",
    examples: [
      { emoji: "🎬", t: "Movie-night invites", d: "Cast your friends as the ensemble for a themed night." },
      { emoji: "🖼️", t: "Wall art", d: "Unlock HD and print your poster for the wall it deserves." },
      { emoji: "🎉", t: "Event posters", d: "Birthdays and stag/hen nights, but make them cinema." } ],
    faqs: [
      { q: "Does the poster include a movie title?", a: "The AI composes a poster-style image; add your own title text in any editor for a fully personalised one-sheet." },
      { q: "What photo works best?", a: "A clear, well-lit photo with a confident expression — half-body shots compose like real posters." } ] },
  { id: "roast-me", slug: "ai-roast-me", emoji: "🔥", name: "AI Roast Me", photos: "one",
    title: "AI Roast Me — A Brutally Funny Roast From Your Photo | FadLab",
    desc: "Upload a photo and get a short, playful, clean roast written from what the AI sees. Viral, shareable and strictly good-natured. Try it on FadLab.",
    lede: "A brutally funny roast, written from your photo. Strictly good-natured.",
    about: "AI Roast Me reads your photo — the outfit, the pose, the expression, the setting — and writes a short, playful roast about the harmless details. It never touches protected traits, bodies or anything personal; it is the group-chat roast, not the mean kind. Share the screenshot and take your lumps like a champion.",
    examples: [
      { emoji: "😂", t: "Group-chat ammo", d: "Roast your friends' photos (with permission) and start the war." },
      { emoji: "📸", t: "Selfie check", d: "Find out what your favourite selfie is really saying." },
      { emoji: "🎉", t: "Party game", d: "Everyone uploads, everyone gets roasted, nobody is safe." } ],
    faqs: [
      { q: "Is the roast mean?", a: "No — it is written to be playful and clean, based only on visible, harmless details like outfits and poses." },
      { q: "What do I get back?", a: "A short 3–4 line roast as text, written from your photo." } ] }
];

PAGES.push(
  { id: "hairstyle-changer", slug: "ai-hairstyle-changer", emoji: "💇", name: "AI Hairstyle Changer", photos: "one",
    title: "AI Hairstyle Changer — Try Hairstyles on Your Photo | FadLab",
    desc: "Try a buzz cut, long waves, a sleek bob, curls, a skin fade or a clean bald look on your own photo before the salon. 6 styles, free to try.",
    lede: "Try the haircut before you commit to the scissors.",
    about: "Every bad haircut starts with imagination and ends with regret. The AI Hairstyle Changer lets you preview six styles — buzz cut, long and wavy, sleek bob, curly volume, skin fade and clean bald — on your actual photo, changing only the hair and keeping your face, clothes and background untouched. Show your barber the result, not a celebrity photo.",
    examples: [
      { emoji: "✂️", t: "The big chop", d: "Thinking of going short? Preview it tonight, decide tomorrow." },
      { emoji: "🧑‍🦲", t: "Bald preview", d: "Answer the question every man eventually asks — before the clippers do." },
      { emoji: "💈", t: "Show your barber", d: "Bring a photo of the exact cut on your own head. Zero miscommunication." } ],
    faqs: [
      { q: "Does it change anything besides my hair?", a: "No — the tool is instructed to change only the hairstyle and keep your face, skin, clothes and background exactly the same." },
      { q: "Which styles can I try?", a: "Buzz cut, long & wavy, sleek bob, curly volume, skin fade and clean bald. Each try uses one creation — you get 3 free." } ] },
  { id: "outfit-changer", slug: "ai-outfit-changer", emoji: "👔", name: "AI Outfit Changer", photos: "one",
    title: "AI Outfit Changer — Try New Outfits on Your Photo | FadLab",
    desc: "See yourself in a sharp suit, streetwear, traditional attire, sportswear or red-carpet glam — on your own photo, in seconds. Free to try on FadLab.",
    lede: "New outfit, same you — no shopping trip required.",
    about: "The AI Outfit Changer swaps the clothes in your photo while keeping your face, hairstyle, pose and background identical. Preview a tailored suit before the interview, streetwear before you buy it, or full red-carpet glam just because. Five styles, realistic fabric and fit, zero changing rooms.",
    examples: [
      { emoji: "🤵", t: "Interview ready", d: "See the suit on you before the big meeting — confidence included." },
      { emoji: "🧢", t: "Streetwear check", d: "Test the fit's energy on your photo before spending on it." },
      { emoji: "✨", t: "Red carpet glam", d: "Your awards-night look, no stylist required." } ],
    faqs: [
      { q: "Does my face or pose change?", a: "No — only the outfit changes. Face, hairstyle, pose and background stay exactly as they are." },
      { q: "Which outfits are included?", a: "Sharp suit, streetwear, traditional attire, sporty and red-carpet glam — pick one per creation." } ] },
  { id: "photo-restore", slug: "restore-old-photo", emoji: "🖼️", name: "Restore Old Photo", photos: "one",
    title: "Restore Old Photos — Repair & Colourise With AI | FadLab",
    desc: "Repair scratches, tears, stains and fading in old family photos and colourise them naturally with AI. Bring your history back to life. Free to try.",
    lede: "Bring faded, damaged family photos back to life — in colour.",
    about: "Every family has a shoebox of fading photos: grandparents young, parents as kids, houses that no longer exist. Restore Old Photo repairs scratches, tears, stains and fading, sharpens the details and colourises black-and-white images naturally — while keeping the people and the scene exactly as they were. It is the FadLab tool most likely to make your mother cry (in the good way).",
    examples: [
      { emoji: "👵", t: "Grandparents, young again", d: "Restore the only photo of your grandparents' wedding day." },
      { emoji: "🎁", t: "The perfect gift", d: "A restored, colourised family photo, framed, beats any shop-bought present." },
      { emoji: "🌈", t: "Colourise B&W", d: "See the black-and-white family archive in realistic colour for the first time." } ],
    faqs: [
      { q: "How damaged can the photo be?", a: "Scratches, stains, fading and moderate tears restore well. Very heavy damage (missing faces, extreme blur) may only improve partially — trying is free." },
      { q: "How do I digitise a printed photo?", a: "Photograph it straight-on in good light, avoiding glare, or scan it. Upload the clearest copy you have." },
      { q: "Does it change the people?", a: "No — restoration repairs damage and adds natural colour; it does not restyle or replace anyone." } ] },
  { id: "bg-changer", slug: "ai-background-changer", emoji: "🌅", name: "AI Background Changer", photos: "one",
    title: "AI Background Changer — Replace Photo Backgrounds | FadLab",
    desc: "Put yourself on a tropical beach, a neon city street, in a pro studio, the mountains or a cosy café — one photo, five worlds. Free to try on FadLab.",
    lede: "Same you, whole new world behind you.",
    about: "A great photo with a messy background is a background problem, not a photo problem. The AI Background Changer keeps you exactly as you are — face, hair, clothes, pose — and rebuilds the scene behind you with matching light and shadows: tropical beach, city night, pro studio, mountains or cosy café.",
    examples: [
      { emoji: "🏖️", t: "Instant holiday", d: "Your living-room selfie, relocated to a tropical beach." },
      { emoji: "🎙️", t: "Clean profile shots", d: "The studio backdrop turns any snap into a professional photo." },
      { emoji: "🌃", t: "City-night energy", d: "Neon bokeh for creators, gamers and night owls." } ],
    faqs: [
      { q: "Will the lighting on me match the new background?", a: "Yes — the AI relights and shadows you to sit naturally in the new scene." },
      { q: "Which backgrounds are available?", a: "Tropical beach, city night, pro studio, mountains and cosy café — one per creation." } ] },
  { id: "superhero-portrait", slug: "ai-superhero-portrait", emoji: "⚡", name: "Superhero Portrait", photos: "one",
    title: "AI Superhero Portrait — Become a Movie Superhero | FadLab",
    desc: "Cape, armoured costume, city at dusk, hero lighting: turn your photo into a cinematic superhero portrait. Free to try on FadLab.",
    lede: "Cape. City. Hero lighting. Your superhero debut.",
    about: "Superhero Portrait casts you in the movie: a heroic pose, a flowing cape and a detailed blue-and-silver armoured costume, a skyline at dusk and full cinematic hero lighting — with your face kept recognisably yours. No logos, no existing characters: an original hero, played by you.",
    examples: [
      { emoji: "🦸", t: "Hero avatars", d: "A profile picture with main-character energy." },
      { emoji: "🎁", t: "Superhero gifts", d: "Turn your kid, partner or dad into the hero of their own poster." },
      { emoji: "🎬", t: "Poster walls", d: "Unlock HD and print a cinema-grade hero portrait." } ],
    faqs: [
      { q: "Is it a specific comic character?", a: "No — the costume is original (no logos or existing characters). The hero is you." },
      { q: "What photo works best?", a: "A clear, confident photo — half or full body gives the cape room to fly." } ] },
  { id: "wedding-portrait", slug: "ai-wedding-portrait", emoji: "💍", name: "Wedding Couple Portrait", photos: "two",
    title: "AI Wedding Portrait — A Wedding Photo of You Two | FadLab",
    desc: "Upload photos of you and your partner and get an elegant wedding portrait: gown, suit, golden garden light. The wedding photo you never got. Free to try.",
    lede: "The wedding portrait you never got — in one click.",
    about: "Maybe the wedding was small, the photos were lost, or the big day is still ahead of you. Wedding Couple Portrait takes one photo of each of you and creates an elegant, photorealistic wedding portrait — classic gown and suit, a romantic garden venue, soft golden light. For anniversaries, invitations, and the frame on the wall.",
    examples: [
      { emoji: "💌", t: "Save-the-dates", d: "A wedding portrait for invitations before the real day arrives." },
      { emoji: "🎉", t: "Anniversaries", d: "Recreate the wedding portrait for the milestone years." },
      { emoji: "🖼️", t: "The wall frame", d: "Unlock HD and print the portrait you always meant to have." } ],
    faqs: [
      { q: "Which photos do I need?", a: "One clear photo of each partner, faces visible and unobstructed. The tool combines both into one portrait." },
      { q: "Can we use it for a real wedding invitation?", a: "Many couples do — just remember it is an AI portrait, and your real day will look even better." } ] },
  { id: "passport-photo", slug: "passport-photo-maker", emoji: "🪪", name: "Passport & ID Photo", photos: "one",
    title: "Passport Photo Maker — ID-Ready Photo From a Selfie | FadLab",
    desc: "Turn a selfie into a clean passport or ID photo: plain light background, even lighting, head and shoulders centred. Free to try on FadLab.",
    lede: "A clean, ID-ready photo: plain background, even light, zero fuss.",
    about: "Photo booths are never there when you need one. Passport & ID Photo converts a normal selfie into a clean identification-style photo — plain light-grey background, even frontal lighting, head and shoulders centred, natural colours — while keeping your face exactly recognisable. Useful for job applications, memberships, school and office IDs, and document prep.",
    examples: [
      { emoji: "📄", t: "Job applications", d: "A clean ID-style photo for CVs and application portals." },
      { emoji: "🏢", t: "Office & school IDs", d: "Consistent, professional photos without the booth queue." },
      { emoji: "🪪", t: "Document prep", d: "Prepare a tidy photo before your official appointment." } ],
    faqs: [
      { q: "Is this guaranteed to pass official passport rules?", a: "No AI photo can guarantee acceptance — every country has strict, specific rules. Use this for applications, profiles and prep, and always check your authority's official requirements for a passport itself." },
      { q: "What photo should I upload?", a: "A clear, front-facing photo with your face unobstructed and no sunglasses or heavy filters." } ] },
  { id: "pet-portrait", slug: "ai-pet-portrait", emoji: "🐾", name: "Pet Portrait", photos: "one",
    title: "AI Pet Portrait — Your Pet as Royalty, Oil-Painting Style | FadLab",
    desc: "Turn your dog or cat into a majestic renaissance royal portrait: regal outfit, painted texture, their face unmistakable. Free to try on FadLab.",
    lede: "Your pet, painted like royalty. As they always believed they were.",
    about: "Pet Portrait paints your dog or cat as renaissance royalty — an elegant royal outfit, a regal pose, a rich dark background and a classic oil-painting texture — keeping their face, fur colour and markings unmistakably theirs. The framed-pet-portrait gift economy exists for a reason, and your pet is about to join the aristocracy.",
    examples: [
      { emoji: "👑", t: "The royal gift", d: "A framed portrait of their pet is the gift dog and cat people actually want." },
      { emoji: "🖼️", t: "Wall art", d: "Unlock HD and hang His or Her Majesty above the sofa." },
      { emoji: "🐶", t: "Pet profiles", d: "A portrait fit for your pet's own social media empire." } ],
    faqs: [
      { q: "Which pets does it work for?", a: "Dogs and cats work best. Other pets can work too — a clear photo with the face visible gives the best portrait." },
      { q: "Will it still look like my pet?", a: "Yes — the painting keeps your pet's face, fur colour and markings recognisable." } ] },
  { id: "new-year-portrait", slug: "new-year-portrait-ai", emoji: "🎆", name: "New Year 2027 Portrait", photos: "one",
    title: "New Year 2027 Portrait — Golden Celebration AI Photo | FadLab",
    desc: "Ring in 2027 with a glamorous celebration portrait: party outfit, golden confetti, fireworks bokeh. Seasonal and free to try on FadLab.",
    lede: "Ring in 2027 with a golden celebration portrait.",
    about: "New Year 2027 Portrait dresses your photo for the biggest night of the year: an elegant party outfit, golden confetti, soft fireworks bokeh and warm festive light. Make it your New Year's Eve post, your party invitation photo, or the first profile picture of 2027.",
    examples: [
      { emoji: "🥂", t: "NYE posts", d: "The midnight post, upgraded to red-carpet standard." },
      { emoji: "🎉", t: "Party invites", d: "Host energy: your portrait on the invitation." },
      { emoji: "✨", t: "New year, new profile", d: "Start 2027 with a profile picture that matches the resolution list." } ],
    faqs: [
      { q: "Is this only for New Year's Eve?", a: "It is a seasonal style — golden celebration portraits work for any big party or milestone, all year round." },
      { q: "What should I wear in my photo?", a: "Anything — the AI restyles you into an elegant party outfit as part of the portrait." } ] },
  { id: "tattoo-tryon", slug: "tattoo-try-on", emoji: "🖋️", name: "Tattoo Try-On", photos: "one",
    title: "Tattoo Try-On — See Tattoos on Your Skin Before You Ink | FadLab",
    desc: "Preview a minimal line tattoo, tribal sleeve, Japanese dragon or floral shoulder piece on your own photo — before it is forever. Free to try on FadLab.",
    lede: "See the ink on your skin before it is forever.",
    about: "Tattoos are the most permanent fashion decision there is, so preview them properly. Tattoo Try-On inks one of four designs onto your photo — a minimal forearm line piece, a bold tribal sleeve, a Japanese dragon on the upper arm, or a delicate floral shoulder piece — following your body's contours and lighting so it looks like the real thing.",
    examples: [
      { emoji: "〰️", t: "First tattoo nerves", d: "A minimal line piece is the classic first step — see it on you first." },
      { emoji: "🔱", t: "The sleeve question", d: "Tribal full sleeve: life decision or great idea? Preview decides." },
      { emoji: "🐉", t: "Dragon energy", d: "A Japanese dragon wrap, without the six sessions (yet)." } ],
    faqs: [
      { q: "Which tattoo styles are available?", a: "Minimal line (forearm), tribal sleeve, Japanese dragon (upper arm) and floral (shoulder) — one design per creation." },
      { q: "What photo works best?", a: "A photo where the arm or shoulder is clearly visible and uncovered — the tattoo is placed on the skin in the photo." },
      { q: "Can I show the result to my tattoo artist?", a: "Yes — a preview on your own photo is a great starting reference for placement and scale." } ] }
);

/* ---------- Generation ---------- */
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const HOW = {
  one: ["Upload one photo", "A clear, front-facing photo works best. It is sent to the AI engine to create your result — nothing is posted anywhere."],
  two: ["Upload two photos", "This tool combines two photos — the page tells you exactly which two. Both are sent to the AI engine; nothing is posted anywhere."],
  text: ["Type or paste your text", "No photo needed. Your text is sent to the AI voice engine and turned into speech."]
};

function pageHTML(p, related) {
  const url = SITE + "/" + p.slug;
  const how = HOW[p.photos];
  const steps = [
    { b: "1. " + how[0], p: how[1] },
    { b: "2. The AI creates it", p: p.photos === "text" ? "Your audio is usually ready in under a minute. Download the MP3 or play it right here." : "Most results are ready in about 30 seconds (videos take a few minutes). Free results carry a small FadLab watermark." },
    { b: "3. Download or unlock HD", p: "Share the free version anywhere, or unlock full HD with no watermark from $2.99 via PayPal. New visitors get 3 free creations — no sign-up." }
  ];
  const faqs = p.faqs.concat(SHARED_FAQS);
  const faqHTML = faqs.map(f => `      <div class="q"><b>${esc(f.q)}</b><p>${esc(f.a)}</p></div>`).join("\n");
  const faqJSON = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } }))
  };
  const exHTML = p.examples.map(e => `      <div class="example"><div class="emoji">${e.emoji}</div><b>${esc(e.t)}</b><p>${esc(e.d)}</p></div>`).join("\n");
  const relHTML = related.map(r => `      <a href="/${r.slug}">${r.emoji} ${esc(r.name)}<span>${esc(r.lede)}</span></a>`).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="FadLab">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://fadlab.vip/assets/og-image.jpg">
<meta name="twitter:image" content="https://fadlab.vip/assets/og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.title)}">
<meta name="twitter:description" content="${esc(p.desc)}">
<meta name="theme-color" content="#0a0a14">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/styles.css">
<script type="application/ld+json">${JSON.stringify(faqJSON)}</script>
</head>
<body>
<div class="bg-glow" aria-hidden="true"></div>
<header class="topbar">
  <a class="logo" href="/">Fad<span>Lab</span></a>
  <div class="topbar-right"><a class="btn btn-small btn-ghost" href="/#/">Open FadLab</a></div>
</header>
<main class="landing">
  <a class="crumb" href="/">← All FadLab tools</a>
  <h1>${p.emoji} ${esc(p.name)} — <span class="grad">${esc(p.lede)}</span></h1>
  <p class="lede">${esc(p.about)}</p>
  <div class="cta-row">
    <a class="btn btn-cta btn-big" style="max-width:420px" href="/#/tool/${p.id}">✨ Create yours free</a>
    <span class="cta-note">3 free creations · No sign-up · Results in ~30 seconds</span>
  </div>
  <h2>How it works</h2>
  <div class="how">
${steps.map(s => `    <div class="step"><b>${esc(s.b)}</b><p>${esc(s.p)}</p></div>`).join("\n")}
  </div>
  <h2>What people make with it</h2>
  <div class="examples">
${exHTML}
  </div>
  <h2>Questions</h2>
  <div class="faq">
${faqHTML}
  </div>
  <div class="cta-row" style="margin-top:36px">
    <a class="btn btn-cta btn-big" style="max-width:420px" href="/#/tool/${p.id}">✨ Try ${esc(p.name)} free</a>
  </div>
  <h2>More FadLab tools</h2>
  <div class="more-grid">
${relHTML}
  </div>
  <footer>FadLab · fadlab.vip<br>Free creations include a FadLab watermark. AI results are artistic interpretations, generated on demand.<br><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/refund-policy">Refunds</a></footer>
</main>
<script defer src="/_vercel/insights/script.js"></script>
</body>
</html>
`;
}

function main() {
  /* Cross-check against app.js: every TOOLS entry must have a page and a
     TOOL_PAGES slug that matches, and vice versa. */
  const appSrc = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  const toolIds = [...appSrc.matchAll(/\{\s*id:\s*"([\w-]+)",\s*cat:/g)].map(m => m[1]);
  const pagesBlock = appSrc.slice(appSrc.indexOf("const TOOL_PAGES"));
  const slugMap = {};
  for (const m of pagesBlock.matchAll(/"([\w-]+)":\s*"([\w-]+)"/g)) slugMap[m[1]] = m[2];
  const errors = [];
  for (const id of toolIds) {
    const pg = PAGES.find(x => x.id === id);
    if (!pg) errors.push("app.js tool has no landing page: " + id);
    else if (slugMap[id] !== pg.slug) errors.push("slug mismatch for " + id + ": app.js=" + slugMap[id] + " generator=" + pg.slug);
  }
  for (const pg of PAGES) if (!toolIds.includes(pg.id)) errors.push("landing page has no app.js tool: " + pg.id);
  const slugs = PAGES.map(p => p.slug);
  if (new Set(slugs).size !== slugs.length) errors.push("duplicate slugs in PAGES");
  if (errors.length) { console.error("MISMATCH:\n" + errors.join("\n")); process.exit(1); }

  PAGES.forEach((p, i) => {
    const related = [1, 2, 3, 4].map(k => PAGES[(i + k) % PAGES.length]);
    fs.writeFileSync(path.join(ROOT, p.slug + ".html"), pageHTML(p, related));
  });

  const urls = [{ loc: SITE + "/", changefreq: "daily", priority: "1.0" }]
    .concat(PAGES.map(p => ({ loc: SITE + "/" + p.slug, changefreq: "weekly", priority: "0.8" })))
    .concat(["privacy", "terms", "refund-policy"].map(s => ({ loc: SITE + "/" + s, changefreq: "monthly", priority: "0.3" })));
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map(u => `  <url>\n    <loc>${u.loc}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`).join("\n") +
    `\n</urlset>\n`;
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap);
  console.log("Generated " + PAGES.length + " landing pages + sitemap.xml with " + urls.length + " URLs.");
  console.log("Tools cross-check OK: " + toolIds.length + " tools in app.js, " + PAGES.length + " pages.");
}

main();
