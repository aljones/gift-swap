# Gift Swap

Try it live at <https://gift-swap.ajones.dev/>.

A gift swap drawing you can run in a browser. Type in the group, press
draw, and everyone is assigned someone else to buy for — no organizer,
spreadsheet, or sign-up site needed.

## What it does

Enter names one per line and the page draws the assignments. The title
and gifts-per-person count default sensibly and are editable. Nobody
draws themselves and no giver repeats a recipient.

Names separated by blank lines form groups (couples, households): the
draw skips same-group pairs, and it refuses counts the groups cannot
satisfy.

Once drawn, the results replace the form. **Print** opens the browser
print dialog with a print stylesheet that leaves just the title and the
draw list on paper; **Clear results** is the only way back to the form.

## Share links

There is no backend and no storage, so a share link *is* the exchange:
"Share link" puts the names, title, and (if drawn) the assignments into
a base64url `?d=` query parameter. Anyone holding the link sees the
same page; a link made before a draw lets the recipient draw their own.

Link data is never trusted: names are normalized and any assignments
are re-validated against the draw rules, so a tampered token either
loads as a fresh form or is ignored entirely.

## Serving

`index.html` references its assets with relative paths, so `site/`
serves correctly at any URL path. For a local preview:

```sh
cd site && python3 -m http.server 8000
# open http://localhost:8000/
```

## Development

There is no build step. The tests load `site/app.js` in Node with a
small DOM stub and assert the draw invariants — group rule, self-gift
and repeat rules, infeasible-group refusal, and share-link replay:

```sh
node --test "tests/*.test.mjs"   # Node 22+
```

They run in GitHub Actions on every push and pull request.

## License

Unlicense — see [LICENSE](LICENSE).
