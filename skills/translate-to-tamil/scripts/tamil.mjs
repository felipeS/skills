#!/usr/bin/env node
// Splits a text for translation, checks the Tamil against it, joins the result and looks up Bible verses.
// Needs Node 18 or later and has no dependencies. Only `verse` uses the network.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const USAGE = `node tamil.mjs prepare <text file> [--size 4000] [--dir <work folder>]
node tamil.mjs check <work folder>
node tamil.mjs join <work folder> [--bilingual]
node tamil.mjs verse "<reference>" ["<reference>" ...]`;

const [command, ...rest] = process.argv.slice(2);
const options = {};
const values = [];
for (let i = 0; i < rest.length; i++) {
	if (rest[i] === "--bilingual") options.bilingual = true;
	else if (rest[i].startsWith("--")) options[rest[i].slice(2)] = rest[++i];
	else values.push(rest[i]);
}

function fail(message) {
	console.error(message);
	process.exit(1);
}

// Text

function prepare(file) {
	const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
	// Blank lines separate paragraphs. A text without any has one paragraph per line.
	const paragraphs = text
		.split(/\n\s*\n/.test(text.trim()) ? /\n\s*\n/ : /\n/)
		.map((paragraph) => paragraph.trim())
		.filter(Boolean);
	if (paragraphs.length === 0) throw new Error("The file has no text.");
	const dir = options.dir ?? file.replace(/\.[^./\\]+$/, "") + ".tamil";
	const size = Number(options.size ?? 4000);
	if (!(size > 0)) throw new Error("--size must be a number.");
	fs.mkdirSync(dir, { recursive: true });
	if (fs.readdirSync(dir).some((name) => /^\d+\.ta\.txt$/.test(name))) {
		throw new Error(`${dir} already has translations. Continue there, or choose another --dir.`);
	}
	for (const name of fs.readdirSync(dir)) {
		if (/^\d+\.src\.txt$/.test(name)) fs.rmSync(path.join(dir, name));
	}
	const parts = [];
	let length = Infinity;
	for (const [index, paragraph] of paragraphs.entries()) {
		if (length + paragraph.length > size) {
			parts.push([]);
			length = 0;
		}
		parts.at(-1).push(`[${index + 1}] ${paragraph}`);
		length += paragraph.length;
	}
	fs.writeFileSync(path.join(dir, "source.txt"), parts.flat().join("\n\n") + "\n");
	for (const [index, part] of parts.entries()) {
		fs.writeFileSync(path.join(dir, `${number(index + 1)}.src.txt`), part.join("\n\n") + "\n");
	}
	console.log(`${dir}\n${paragraphs.length} paragraphs in ${parts.length} parts`);
}

function number(value) {
	return String(value).padStart(3, "0");
}

function parse(text) {
	const matches = [...text.matchAll(/^\[(\d+)\][ \t]*/gm)];
	return matches.map((match, index) => ({
		number: Number(match[1]),
		text: text.slice(match.index + match[0].length, matches[index + 1]?.index).trim(),
	}));
}

function load(dir) {
	const files = fs.readdirSync(dir).filter((name) => /^\d+\.src\.txt$/.test(name)).sort();
	if (files.length === 0) throw new Error(`${dir} was not prepared.`);
	return files.map((name) => {
		const target = path.join(dir, name.replace(".src.", ".ta."));
		return {
			name: path.basename(target),
			source: parse(fs.readFileSync(path.join(dir, name), "utf8")),
			tamil: fs.existsSync(target) ? parse(fs.readFileSync(target, "utf8")) : null,
		};
	});
}

// Words that belong to other traditions, and expressions that reviews found to be wrong.
const WORDS = [
	[/கடவுள/, "கடவுள்: write தேவன்"],
	[/நற்செய்தி/, "நற்செய்தி: write சுவிசேஷம்"],
	[/திருத்தூத/, "திருத்தூதர்: write அப்போஸ்தலர்"],
	[/திருச்சபை/, "திருச்சபை: write சபை"],
	[/பூசாரி|குருக்கள்|குருவான/, "a priest is ஆசாரியர்"],
	[/நபி(?![\u0BBE-\u0BCD])/, "நபி: write தீர்க்கதரிசி"],
	[/சீடர/, "சீடர்: write சீஷர்"],
	[/திருவிருந்து|நற்கருணை/, "the Lord's Supper is இராப்போஜனம்"],
	[/புண்ணிய/, "புண்ணியம் is Hindu merit: Christ's merit is தகுதி"],
	[/உடனடி(ச்|யான)? ?சந்தர்ப்ப|உடனடி(த்|யான)? ?தொடர்ப/, "immediate context: say the verses before and after"],
	[/பதில்செயல்/, "பதில்செயல் is not a natural word: say what they did or answered"],
	[/தனிப்பட்ட வருகை/, "a personal return: அவர் தாமே நேரில் வருவார்"],
	[/பயன்படுத்தப்பட்ட (மீட்பு|இரட்சிப்பு)/, "redemption applied: செயல்படுத்தப்படுதல், not 'used'"],
	[/ஏவுகணை/, "ஏவுகணை is a missile: a rocket is ராக்கெட்"],
];

function check(dir) {
	const errors = [];
	const warnings = [];
	let count = 0;
	for (const { name, source, tamil } of load(dir)) {
		if (!tamil) {
			errors.push(`${name} is missing`);
			continue;
		}
		const expected = source.map((paragraph) => paragraph.number).join(" ");
		const found = tamil.map((paragraph) => paragraph.number).join(" ");
		if (expected !== found) {
			errors.push(`${name} must have exactly the paragraphs ${expected}, but has ${found || "none"}`);
		}
		const translations = new Map(tamil.map((paragraph) => [paragraph.number, paragraph.text]));
		for (const { number, text } of source) {
			const translation = translations.get(number);
			if (translation === undefined) continue;
			count++;
			const letters = translation.match(/\p{L}/gu)?.length ?? 0;
			const latin = translation.match(/\p{Script=Latin}/gu)?.length ?? 0;
			if (!translation || (letters > 0 && latin > letters / 2)) {
				errors.push(`[${number}] is not translated`);
				continue;
			}
			const warn = (message) => warnings.push(`[${number}] ${message}`);
			const ratio = translation.length / text.length;
			if (text.length > 150 && ratio < 0.8) warn(`is short (${ratio.toFixed(2)} of the original): is something missing?`);
			if (text.length > 150 && ratio > 1.7) warn(`is long (${ratio.toFixed(2)} of the original): was something added?`);
			const missing = numbers(text);
			for (const value of numbers(translation)) {
				const index = missing.indexOf(value);
				if (index >= 0) missing.splice(index, 1);
			}
			if (missing.length > 0) warn(`lacks the number ${[...new Set(missing)].join(", ")}`);
			for (const [pattern, hint] of WORDS) if (pattern.test(translation)) warn(hint);
			const foreign = translation.match(/[^\p{Script=Tamil}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+/gu);
			if (foreign) warn(`has letters of another script: ${[...new Set(foreign)].join(" ")}`);
			const words = translation.match(/\p{Script=Latin}{3,}/gu);
			if (words) warn(`has words in Latin letters: ${[...new Set(words)].join(" ")}`);
			if (isClosed(text) && !isClosed(translation)) warn("has a quotation that is not opened or not closed");
		}
	}
	for (const error of errors) console.log(`ERROR ${error}`);
	for (const warning of warnings) console.log(`look at ${warning}`);
	console.log(`${count} paragraphs checked, ${errors.length} errors, ${warnings.length} to look at`);
	if (errors.length > 0) process.exitCode = 1;
}

/** The five books of Moses are numbered in German only. */
function numbers(text) {
	return text.replace(/\b[1-5]\.? ?Mose\b/g, "").match(/\d+/g) ?? [];
}

/** Whether every double quotation mark has its partner. German closes with the mark that English opens with. */
function isClosed(text) {
	const count = (characters) => [...text].filter((character) => characters.includes(character)).length;
	return count("„«") > 0
		? count("„«") === count("“”»")
		: count("“") === count("”") && count('"') % 2 === 0;
}

function join(dir) {
	const parts = load(dir);
	const missing = parts.filter((part) => !part.tamil).map((part) => part.name);
	if (missing.length > 0) throw new Error(`Still missing: ${missing.join(", ")}`);
	const translations = new Map(parts.flatMap((part) => part.tamil).map(({ number, text }) => [number, text]));
	const paragraphs = parts.flatMap((part) => part.source);
	const text = options.bilingual
		? paragraphs.map(({ number, text }) => `[${number}] ${text}\n\n${translations.get(number) ?? ""}`).join("\n\n---\n\n")
		: paragraphs.map(({ number }) => translations.get(number) ?? "").join("\n\n");
	const file = path.join(dir, options.bilingual ? "bilingual.md" : "tamil.txt");
	fs.writeFileSync(file, text + "\n");
	console.log(file);
}

// Bible

// Number, Tamil name, then German and English names and abbreviations.
const BOOKS = `ஆதியாகமம்|1mose|genesis|gen|1mo
யாத்திராகமம்|2mose|exodus|ex|2mo
லேவியராகமம்|3mose|levitikus|leviticus|lev|3mo
எண்ணாகமம்|4mose|numeri|numbers|num|4mo
உபாகமம்|5mose|deuteronomium|deuteronomy|deut|dtn|5mo
யோசுவா|josua|joshua|jos
நியாயாதிபதிகள்|richter|judges|ri|judg
ரூத்|ruth|rut
1 சாமுவேல்|1samuel|1sam
2 சாமுவேல்|2samuel|2sam
1 இராஜாக்கள்|1könige|1kings|1kön|1kgs
2 இராஜாக்கள்|2könige|2kings|2kön|2kgs
1 நாளாகமம்|1chronik|1chronicles|1chr
2 நாளாகமம்|2chronik|2chronicles|2chr
எஸ்றா|esra|ezra|esr
நெகேமியா|nehemia|nehemiah|neh
எஸ்தர்|ester|esther|est
யோபு|hiob|job|ijob|hi
சங்கீதம்|psalmen|psalms|psalm|ps
நீதிமொழிகள்|sprüche|proverbs|spr|prov
பிரசங்கி|prediger|kohelet|ecclesiastes|pred|eccl
உன்னதப்பாட்டு|hoheslied|hohelied|songofsongs|songofsolomon|hld|song
ஏசாயா|jesaja|isaiah|jes|isa
எரேமியா|jeremia|jeremiah|jer
புலம்பல்|klagelieder|lamentations|klgl|lam
எசேக்கியேல்|hesekiel|ezechiel|ezekiel|hes|ezek
தானியேல்|daniel|dan
ஓசியா|hosea|hos
யோவேல்|joel
ஆமோஸ்|amos|am
ஒபதியா|obadja|obadiah|ob
யோனா|jona|jonah|jon
மீகா|micha|micah|mi|mic
நாகூம்|nahum|nah
ஆபகூக்|habakuk|habakkuk|hab
செப்பனியா|zefanja|zephanja|zephaniah|zef|zeph
ஆகாய்|haggai|hag
சகரியா|sacharja|zechariah|sach|zech
மல்கியா|maleachi|malachi|mal
மத்தேயு|matthäus|matthew|mt|matt
மாற்கு|markus|mark|mk
லூக்கா|lukas|luke|lk
யோவான்|johannes|john|joh|jn
அப்போஸ்தலர்|apostelgeschichte|acts|apg
ரோமர்|römer|romans|röm|rom
1 கொரிந்தியர்|1korinther|1corinthians|1kor|1cor
2 கொரிந்தியர்|2korinther|2corinthians|2kor|2cor
கலாத்தியர்|galater|galatians|gal
எபேசியர்|epheser|ephesians|eph
பிலிப்பியர்|philipper|philippians|phil
கொலோசெயர்|kolosser|colossians|kol|col
1 தெசலோனிக்கேயர்|1thessalonicher|1thessalonians|1thess
2 தெசலோனிக்கேயர்|2thessalonicher|2thessalonians|2thess
1 தீமோத்தேயு|1timotheus|1timothy|1tim
2 தீமோத்தேயு|2timotheus|2timothy|2tim
தீத்து|titus|tit
பிலேமோன்|philemon|phlm
எபிரெயர்|hebräer|hebrews|hebr|heb
யாக்கோபு|jakobus|james|jak|jas
1 பேதுரு|1petrus|1peter|1petr|1pet
2 பேதுரு|2petrus|2peter|2petr|2pet
1 யோவான்|1johannes|1john|1joh|1jn
2 யோவான்|2johannes|2john|2joh|2jn
3 யோவான்|3johannes|3john|3joh|3jn
யூதா|judas|jude|jud
வெளிப்படுத்தின விசேஷம்|offenbarung|revelation|offb|rev`
	.split("\n")
	.map((line) => line.split("|"));

/** Reads "Kol 1:15-20", "1. Korinther 13,4-7", "John 3:16" or "Psalm 130". */
function reference(text) {
	const match = /^\s*(.*\p{L}\.?)\s*(\d+)(?:\s*[:,]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\D*$/u.exec(text);
	const name = match?.[1].toLowerCase().replace(/[\s.]/g, "");
	const book = BOOKS.findIndex(([, ...names]) => names.includes(name));
	if (!match || book < 0) throw new Error(`Cannot read the reference "${text}". Write it like "Kol 1:15-20" or "John 3:16".`);
	const from = match[3] ? Number(match[3]) : 1;
	return { book, chapter: Number(match[2]), from, to: match[4] ? Number(match[4]) : match[3] ? from : Infinity };
}

async function verse(texts) {
	const wanted = texts.map(reference);
	for (const { book, chapter, from, to } of wanted) {
		const verses = await loadChapter(book + 1, chapter);
		console.log(`\n${BOOKS[book][0]} ${chapter}`);
		// The Tamil Bible often moves a clause into a neighbouring verse, so show those as well.
		for (const { verse, text } of verses) {
			if (verse < from - 2 || verse > to + 2) continue;
			console.log(`${verse >= from && verse <= to ? "*" : " "}${verse} ${text}`);
		}
	}
}

/** The Tamil Bible, Old Version, one request at a time and kept on this computer. */
async function loadChapter(book, chapter) {
	const cache = path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"), "translate-to-tamil");
	const file = path.join(cache, `${book}-${chapter}.json`);
	const cached = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null);
	if (cached()) return cached();
	fs.mkdirSync(cache, { recursive: true });
	const lock = path.join(cache, "lock");
	for (;;) {
		try {
			fs.mkdirSync(lock);
			break;
		} catch {
			const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
			if (age > 120_000) fs.rmSync(lock, { recursive: true, force: true });
			await pause(300);
			if (cached()) return cached();
		}
	}
	try {
		if (cached()) return cached();
		for (let attempt = 1; ; attempt++) {
			const response = await fetch(`https://bolls.life/get-text/TBSI/${book}/${chapter}/`, { signal: AbortSignal.timeout(20_000) });
			if (response.ok) {
				const verses = (await response.json()).map(({ verse, text }) => ({
					verse,
					text: text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
				}));
				if (verses.length === 0) throw new Error(`There is no chapter ${chapter} in ${BOOKS[book - 1][0]}.`);
				fs.writeFileSync(file + ".new", JSON.stringify(verses));
				fs.renameSync(file + ".new", file);
				await pause(1500);
				return verses;
			}
			if (attempt === 4) throw new Error(`bolls.life answered ${response.status}. Try again later, or go on without the verse.`);
			await pause(4000 * attempt);
		}
	} finally {
		fs.rmSync(lock, { recursive: true, force: true });
	}
}

function pause(milliseconds) {
	return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

try {
	if (command === "prepare" && values.length === 1) prepare(values[0]);
	else if (command === "check" && values.length === 1) check(values[0]);
	else if (command === "join" && values.length === 1) join(values[0]);
	else if (command === "verse" && values.length > 0) await verse(values);
	else fail(USAGE);
} catch (error) {
	fail(error.message);
}
