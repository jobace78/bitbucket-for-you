# Bitbucket for you

Your open pull requests on Bitbucket Cloud, sorted by whose turn it is.

Bitbucket lists pull requests by date. It does not tell you that the author has already pushed the changes you asked for, so
you have to open them one by one to find out. This page reads what happened in each pull request and puts it in a column:

| Column | What it means |
|---|---|
| To review | No reviewer has answered |
| In progress | A reviewer has answered and the conversation goes on |
| Review again | The author has already answered the requested changes |
| Ready to merge | Approved, and nobody requests changes |

The ones with a blue border are waiting for you.

![The page with invented pull requests](preview.png)

## Use it

Open <https://jobace78.github.io/bitbucket-for-you/>, or [the demo](https://jobace78.github.io/bitbucket-for-you/?demo) with
invented data, which needs no account.

The page asks for your Atlassian email and an API token.
[Create the token](https://id.atlassian.com/manage-profile/security/api-tokens) with "Create API token with scopes", choose
Bitbucket and select only these scopes ([documentation](https://support.atlassian.com/bitbucket-cloud/docs/create-an-api-token/)):

- `read:pullrequest:bitbucket`
- `read:user:bitbucket`
- `read:workspace:bitbucket`

The page is in English or Spanish, following your browser. It asks Bitbucket again every 5 minutes while you are looking at it.
The search box looks in what is on the page: repository, number, title and people.

To have it as an application with its own window, install it: in Chrome, with the icon at the right of the address bar; in Safari,
with File, Add to Dock.

## Your token

- There is no server. The page runs in your browser and talks only to `api.bitbucket.org`, and it only reads.
- The token and the last list of pull requests are kept in the local storage of your browser, not encrypted. The link at the
  bottom of the page deletes both.
- Every page under `jobace78.github.io` shares that storage, so another page published there could read the token. If you do not
  want to trust that, fork the repository and publish your own copy.

## How it decides

- A reviewer gives the turn to the author with a request for changes or a new comment. A reply in a thread does not.
- The author gives it back with a push, a comment or a reply. Merging the destination branch does not count.
- Pull requests that have waited for more than 30 days are folded at the end of their column, under "No activity".

Bitbucket has no public request for "pull requests where I am a reviewer", so the page uses the one that the Bitbucket site uses.
It is not documented and may change. If it stops working, the page looks for pull requests of the authors it already knows, and
warns that some may be missing.

## Work on it

There is nothing to build or install. With [mise](https://mise.jdx.dev):

```shell
mise run serve # http://127.0.0.1:8000
mise run test
```

Without it, run `python3 -m http.server --bind 127.0.0.1` and `node --test`, with Node.js 26.

`index.html`, `page.js` and `index.css` are the page; `index.js` only loads it. `src/` has everything that does not need a
browser, with its tests in `tests/`. To add a language, copy a block of `src/texts.js` and translate it.

## License

MIT, see [LICENSE](LICENSE). The colours are the design tokens of Atlassian (`@atlaskit/tokens`, Apache-2.0). The title
uses Nunito, under the [SIL Open Font License](fonts/LICENSE). This project is not affiliated with Atlassian.
