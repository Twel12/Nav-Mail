import { describe, expect, it } from "vitest";
import {
  type Block,
  type BlockType,
  applyMarkdownShortcut,
  backspaceAtStart,
  blocksToHtml,
  blocksToText,
  convertBlock,
  nearestEditable,
  newBlock,
  splitBlock,
  textToBlocks,
  toggleBlockType,
} from "./blocks";

const block = (type: BlockType, text = "", id = text || type): Block => ({ id, type, text });

describe("applyMarkdownShortcut", () => {
  it.each<[string, BlockType]>([
    ["- ", "bullet"],
    ["1. ", "numbered"],
    ["[] ", "todo"],
    ["# ", "h1"],
    ["## ", "h2"],
    ["> ", "quote"],
    ["```", "code"],
  ])("turns %j into %s", (prefix, type) => {
    const edit = applyMarkdownShortcut([block("text")], 0, `${prefix}rest`);
    expect(edit?.blocks[0]).toMatchObject({ type, text: "rest" });
  });

  it("ignores blocks that already have a type", () => {
    expect(applyMarkdownShortcut([block("bullet")], 0, "- ")).toBeNull();
  });
});

describe("splitBlock", () => {
  it("moves the text after the caret into a new block", () => {
    const { blocks, focus } = splitBlock([block("text", "hello world")], 0, 5);
    expect(blocks.map((b) => b.text)).toEqual(["hello", " world"]);
    expect(focus).toEqual({ id: blocks[1].id, offset: 0 });
  });

  it("continues lists", () => {
    const { blocks } = splitBlock([block("bullet", "one")], 0, 3);
    expect(blocks[1].type).toBe("bullet");
  });

  it("starts plain text after a heading", () => {
    const { blocks } = splitBlock([block("h1", "Title")], 0, 5);
    expect(blocks[1].type).toBe("text");
  });

  it("leaves the list on an empty item", () => {
    const { blocks } = splitBlock([block("todo")], 0, 0);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe("text");
  });
});

describe("backspaceAtStart", () => {
  it("turns a typed block back into text", () => {
    expect(backspaceAtStart([block("quote", "q")], 0)?.blocks[0].type).toBe("text");
  });

  it("merges into the previous block", () => {
    const edit = backspaceAtStart([block("text", "ab"), block("text", "cd")], 1);
    expect(edit?.blocks.map((b) => b.text)).toEqual(["abcd"]);
    expect(edit?.focus).toEqual({ id: "ab", offset: 2 });
  });

  it("removes a divider above", () => {
    const edit = backspaceAtStart([block("divider"), block("text", "x")], 1);
    expect(edit?.blocks.map((b) => b.type)).toEqual(["text"]);
  });

  it("does nothing on the first text block", () => {
    expect(backspaceAtStart([block("text", "x")], 0)).toBeNull();
  });
});

describe("convertBlock", () => {
  it("changes the type and keeps the caret", () => {
    const edit = convertBlock([block("text", "x")], 0, "h2", "x", 1);
    expect(edit.blocks[0].type).toBe("h2");
    expect(edit.focus.offset).toBe(1);
  });

  it("replaces an empty block with a divider and a new line", () => {
    const edit = convertBlock([block("text")], 0, "divider", "", 0);
    expect(edit.blocks.map((b) => b.type)).toEqual(["divider", "text"]);
  });

  it("keeps existing text above a new divider", () => {
    const edit = convertBlock([block("text", "x")], 0, "divider", "x", 1);
    expect(edit.blocks.map((b) => b.type)).toEqual(["text", "divider", "text"]);
  });
});

describe("nearestEditable", () => {
  it("skips dividers", () => {
    const blocks = [block("text", "a"), block("divider"), block("text", "b")];
    expect(nearestEditable(blocks, 2, -1)?.text).toBe("a");
    expect(nearestEditable(blocks, 0, 1)?.text).toBe("b");
  });
});

describe("blocksToText", () => {
  it("renders lists and restarts numbering after other blocks", () => {
    const blocks = [
      block("numbered", "one"),
      block("numbered", "two"),
      block("text", "break"),
      block("numbered", "again"),
      { ...block("todo", "done"), checked: true },
      block("bullet", "dot"),
    ];
    expect(blocksToText(blocks)).toBe("1. one\n2. two\nbreak\n1. again\n☑ done\n• dot");
  });
});

describe("blocksToHtml", () => {
  it("groups lists and escapes text", () => {
    const blocks = [
      newBlock("text"),
      newBlock("h1", "Plan <v2>"),
      newBlock("bullet", "one"),
      newBlock("bullet", "two & more"),
      newBlock("numbered", "first"),
      { ...newBlock("todo", "ship"), checked: true },
      newBlock("divider"),
      newBlock("text", "line\nbreak"),
      newBlock("text"),
    ];
    expect(blocksToHtml(blocks)).toBe(
      "<h1>Plan &lt;v2&gt;</h1>" +
        "<ul><li>one</li><li>two &amp; more</li></ul>" +
        "<ol><li>first</li></ol>" +
        '<ul style="list-style:none;padding-left:0"><li>☑ ship</li></ul>' +
        "<hr>" +
        "<div>line<br>break</div>",
    );
  });

  it("keeps empty lines between paragraphs", () => {
    const blocks = [newBlock("text", "a"), newBlock("text"), newBlock("text", "b")];
    expect(blocksToHtml(blocks)).toBe("<div>a</div><div><br></div><div>b</div>");
  });

  it("is empty for an empty editor", () => {
    expect(blocksToHtml([newBlock(), newBlock()])).toBe("");
  });
});

describe("toggleBlockType", () => {
  it("turns a line into a list and back", () => {
    const blocks = [newBlock("text", "milk")];
    const listed = toggleBlockType(blocks, 0, "bullet", 2);
    expect(listed.blocks[0]).toMatchObject({ type: "bullet", text: "milk" });
    expect(listed.focus).toEqual({ id: blocks[0].id, offset: 2 });
    expect(toggleBlockType(listed.blocks, 0, "bullet", 2).blocks[0].type).toBe("text");
  });

  it("switches between list kinds", () => {
    const blocks = [newBlock("bullet", "milk")];
    expect(toggleBlockType(blocks, 0, "numbered", 0).blocks[0].type).toBe("numbered");
  });
});

describe("textToBlocks", () => {
  const shape = (blocks: Block[]) =>
    blocks.map(({ type, text, checked }) => ({ type, text, checked }));

  it("reads back what blocksToText wrote", () => {
    const blocks = [
      newBlock("text", "Hi Maya,"),
      newBlock("text", ""),
      newBlock("bullet", "milk"),
      newBlock("numbered", "first"),
      newBlock("numbered", "second"),
      { ...newBlock("todo", "call"), checked: true },
      { ...newBlock("todo", "book"), checked: false },
      newBlock("quote", "said"),
      newBlock("divider"),
      newBlock("text", "Alex"),
    ];
    expect(shape(textToBlocks(blocksToText(blocks)))).toEqual(shape(blocks));
  });

  it("starts empty drafts with one text block", () => {
    expect(shape(textToBlocks(""))).toEqual([{ type: "text", text: "", checked: undefined }]);
  });

  it("splits Windows line endings", () => {
    expect(textToBlocks("a\r\nb").map((block) => block.text)).toEqual(["a", "b"]);
  });
});
