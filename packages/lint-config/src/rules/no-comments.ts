import { defineRule } from "vite-plus/lint/plugins";

const ALLOWED_COMMENT =
	/^\s*(?:(?:eslint|oxlint)-(?:disable|enable)(?:-(?:next-)?line)?\b|@ts-(?:expect-error|ignore|nocheck|check)\b|@vitest-environment\b|vite-ignore\b|(?:c8|istanbul|v8)\s+ignore\b|prettier-ignore\b|@vue-ignore\b|@__PURE__\b|#__PURE__\b|#\s*sourceMappingURL=|SAFETY\s*:|\/\s*<reference\b)/u;

const TLA_TS_DIRECTIVE =
	/^\s*(?:\*\s*)?@(?:actionConstraint|always|alwaysEventually|constraint|eventually|eventuallyAlways|fair|leadsTo|refines|strongFair|symmetric|view)\s*$/u;

export const noCommentsRule = defineRule({
	meta: {
		type: "problem",
		fixable: "code",
		docs: {
			description:
				"Disallow comments. Only lint, TypeScript, test-runner, bundler and tla-ts directives, and `SAFETY:` justifications, are allowed.",
		},
		messages: {
			comment:
				"Comments are not allowed. Put the fact in a name, a type, a test, or a lint rule.",
		},
	},
	createOnce(context) {
		return {
			Program() {
				const source = context.sourceCode;
				const removalRange = (comment: { start: number; end: number }) => {
					const text = source.text;
					const lineStart = text.lastIndexOf("\n", comment.start - 1) + 1;
					const lineEndIndex = text.indexOf("\n", comment.end);
					const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex;
					const before = text.slice(lineStart, comment.start);
					const after = text.slice(comment.end, lineEnd);
					if (before.trim() === "") {
						return [
							lineStart,
							after.trim() === "" && lineEndIndex !== -1 ? lineEnd + 1 : comment.end,
						] as const;
					}
					return [
						lineStart + before.trimEnd().length,
						after.trim() === "" ? lineEnd : comment.end,
					] as const;
				};

				let safetyLine = -1;
				for (const comment of source.getAllComments()) {
					const loc = source.getLoc(comment);
					if (comment.type === "Line" && safetyLine !== -1 && loc.start.line === safetyLine + 1) {
						safetyLine = loc.end.line;
						continue;
					}
					safetyLine = -1;
					if (comment.type !== "Shebang" && /^\s*SAFETY\s*:/u.test(comment.value)) {
						safetyLine = loc.end.line;
						continue;
					}
					if (comment.type === "Shebang" || ALLOWED_COMMENT.test(comment.value)) continue;
					if (TLA_TS_DIRECTIVE.test(comment.value)) continue;
					context.report({
						loc,
						messageId: "comment",
						fix: (fixer) => fixer.removeRange(removalRange(comment)),
					});
				}
			},
		};
	},
});
