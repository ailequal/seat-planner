import { Trans } from "react-i18next";

import { AUTHOR } from "@/lib/author.ts";

/** One line that names the author, with a link to the author's site. */
export function AuthorCredit() {
  return (
    <p data-testid="author-credit">
      <Trans
        ns="common"
        i18nKey="madeBy"
        values={{ name: AUTHOR.name }}
        components={{
          author: (
            <a
              href={AUTHOR.url}
              target="_blank"
              rel="author noopener"
              className="underline underline-offset-4 hover:text-foreground"
            />
          ),
        }}
      />
    </p>
  );
}
