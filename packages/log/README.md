# @opengitcalendar/log

> Part of [Open Git Calendar](https://opengitcalendar.com). This is a building block
> shared by the other packages. To count your commits, use the CLI
> ([`opengitcalendar`](https://www.npmjs.com/package/opengitcalendar)); to show your
> calendar on a site, use [`@opengitcalendar/sdk`](https://www.npmjs.com/package/@opengitcalendar/sdk).
>
> [Source](https://github.com/dot357/opengitcalendar-oss/tree/main/packages/log) ·
> [Issues](https://github.com/dot357/opengitcalendar-oss/issues)


Structured logger shared by the CLI and the API. Every field and error message is redacted (tokens, emails, secret query parameters) before it is written, and errors are serialized to plain objects (`name`, `message`, `code`, `status`, `cause`, optional `stack`). The sink is injected: this package never does I/O itself.

License: MIT.
