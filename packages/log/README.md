# @opengitcalendar/log

Structured logger shared by the CLI and the API. Every field and error message is redacted (tokens, emails, secret query parameters) before it is written, and errors are serialized to plain objects (`name`, `message`, `code`, `status`, `cause`, optional `stack`). The sink is injected: this package never does I/O itself.

License: MIT.
