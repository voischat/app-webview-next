import { defineRule, type ESTree } from "vite-plus/lint/plugins";

const INSET_PROPERTY =
	/^inset(?:-(?:inline|block)(?:-(?:start|end))?|(?:Inline|Block)(?:Start|End)?)?$/;
const INSET_DECLARATION = /(?:^|[;{])\s*inset(?:-(?:inline|block))?(?:-(?:start|end))?\s*:/;

function propertyName(node: ESTree.Node): string | null {
	if (node.type === "Identifier") return node.name;
	if (node.type === "Literal" && typeof node.value === "string") return node.value;
	return null;
}

function isInsetProperty(node: ESTree.Node): boolean {
	const name = propertyName(node);
	return name !== null && INSET_PROPERTY.test(name);
}

function asMember(node: ESTree.Node) {
	if (!("computed" in node) || !("object" in node) || !("property" in node)) return null;
	return node;
}

function isStyleHolder(node: ESTree.Node): boolean {
	if (node.type === "Identifier") return node.name === "style";
	const member = asMember(node);
	return member !== null && !member.computed && propertyName(member.property) === "style";
}

/** Disallow `inset` in styles written at runtime, where the build cannot rewrite it. */
export const noRuntimeInsetRule = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Disallow `inset` in inline styles written at runtime. Chrome below 87 drops it and the build only rewrites CSS files.",
		},
		messages: {
			runtimeInset:
				"Chrome below 87 drops an inline `inset`, and no build step rewrites inline styles. Write `top`, `right`, `bottom`, and `left` instead.",
		},
	},
	createOnce(context) {
		const report = (node: ESTree.Node) => context.report({ node, messageId: "runtimeInset" });
		return {
			Literal(node) {
				if (typeof node.value === "string" && INSET_DECLARATION.test(node.value)) report(node);
			},
			TemplateLiteral(node) {
				if (node.quasis.some((quasi) => INSET_DECLARATION.test(quasi.value.raw))) report(node);
			},
			AssignmentExpression(node) {
				const target = asMember(node.left);
				if (target && isInsetProperty(target.property) && isStyleHolder(target.object)) report(node);
			},
			Property(node) {
				if (node.value.type !== "ObjectExpression" || propertyName(node.key) !== "style") return;
				for (const property of node.value.properties) {
					if (property.type === "Property" && isInsetProperty(property.key)) report(property);
				}
			},
			CallExpression(node) {
				const callee = asMember(node.callee);
				if (!callee || callee.computed) return;
				const method = propertyName(callee.property);
				if (method !== "setProperty" && method !== "removeProperty") return;
				const [argument] = node.arguments;
				if (argument && isInsetProperty(argument)) report(node);
			},
		};
	},
});
