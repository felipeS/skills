# Skills

Skills for AI agents such as Claude Code, Codex and Cursor. Install them with [skills](https://github.com/vercel-labs/skills):

```
npx skills add felipeS/skills
```

## translate-to-tamil

Translates sermons, Bible studies, songs and other Christian texts from German or English into Tamil.

```
npx skills add felipeS/skills --skill translate-to-tamil
```

Then ask your agent, for example: *Translate sermon.txt into Tamil.*

General translators often use Hindu, Muslim or Catholic words for Christian terms, change doctrine by accident, or shorten long texts. This skill gives the agent:

- a word list of about 150 church and Bible terms in German, English and Tamil, which follows the Tamil Bible (Old Version) that Protestant churches read
- a list of mistakes that earlier translations made, with the better wording
- a script that splits long texts, finds missing paragraphs, numbers and wrong words, and joins the result, alone or next to the original
- a lookup for verses of the Tamil Bible, so that quotations sound the way readers know them

The agent translates by itself. No key and no other service is needed. The verse lookup reads from [bolls.life](https://bolls.life), one chapter at a time, and keeps what it has read on your computer.

### How reliable is it?

The words were checked against verses of the Tamil Bible, and translated sermons were compared with the original sentence by sentence, by AI reviewers. **No Tamil speaker has reviewed the whole of it yet.** Treat a result as an automatic translation, and let a Tamil speaker read it before you print it or teach from it.

Do you speak Tamil? Corrections to the [word list](skills/translate-to-tamil/references/terms.md) and the [list of mistakes](skills/translate-to-tamil/references/pitfalls.md) are very welcome, as an issue or a pull request.

## License

[MIT](LICENSE)
