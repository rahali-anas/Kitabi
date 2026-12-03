import { BlockNoteSchema } from "@blocknote/core";
import { createReactInlineContentSpec } from "@blocknote/react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  createContext,
  useContext,
  useMemo,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { db } from "../db";
import { notify } from "../components/ui/toast";
import { Tip } from "../components/ui/tooltip";
import { useUI } from "../store";
import type { EntityKind, ResolvedEntity, ResolverMap } from "../types";
import { buildResolver, resolveName } from "../lib/text";

interface WikiResolverValue {
  resolver: ResolverMap;
  ready: boolean;
}

const WikiResolverContext = createContext<WikiResolverValue>({
  resolver: new Map(),
  ready: false,
});

export function useWikiResolver(): WikiResolverValue {
  return useContext(WikiResolverContext);
}

export function WikiResolverProvider({
  projectId,
  children,
}: {
  projectId: string | null;
  children: ReactNode;
}) {
  const data = useLiveQuery(async () => {
    if (!projectId) return { characters: [], notes: [], storylines: [] };
    const [characters, notes, storylines] = await Promise.all([
      db.characters.where("projectId").equals(projectId).toArray(),
      db.notes.where("projectId").equals(projectId).toArray(),
      db.storylines.where("projectId").equals(projectId).toArray(),
    ]);
    return { characters, notes, storylines };
  }, [projectId]);

  const value = useMemo<WikiResolverValue>(() => {
    if (!data) return { resolver: new Map(), ready: false };
    return {
      resolver: buildResolver(data.characters, data.notes, data.storylines),
      ready: true,
    };
  }, [data]);

  return (
    <WikiResolverContext.Provider value={value}>
      {children}
    </WikiResolverContext.Provider>
  );
}

function entityKindLabel(kind: EntityKind): string {
  if (kind === "character") return "Character";
  if (kind === "note") return "Note";
  return "Storyline";
}

function WikiInlineNode({
  name,
  contentRef,
}: {
  name: string;
  contentRef: (node: HTMLElement | null) => void;
}) {
  const { resolver } = useWikiResolver();
  const openEntity = useUI((state) => state.openEntity);
  const entity = resolveName(resolver, name);

  const activate = () => {
    if (entity) {
      openEntity(entity.kind, entity.id);
    } else {
      notify(
        "Broken link",
        `Nothing named “${name}” exists yet. Create a character, note, or storyline with this name and the link will resolve itself.`,
      );
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate();
    }
  };

  const label = entity
    ? `${entityKindLabel(entity.kind)} · ${entity.name}`
    : `Missing · no character, note, or storyline named “${name}”`;

  return (
    <Tip content={label} side="bottom">
      <span
        ref={contentRef}
        role="link"
        tabIndex={0}
        contentEditable={false}
        data-inline-content-type="wikiLink"
        data-wiki-name={name}
        className={entity ? "wiki-inline is-live" : "wiki-inline is-broken"}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          activate();
        }}
        onKeyDown={onKeyDown}
      >
        {name}
      </span>
    </Tip>
  );
}

export const wikiLinkSpec = createReactInlineContentSpec(
  {
    type: "wikiLink",
    propSchema: {
      name: { default: "" },
    },
    content: "none",
  } as const,
  {
    render: (props) => (
      <WikiInlineNode
        name={props.inlineContent.props.name}
        contentRef={props.contentRef}
      />
    ),
    toExternalHTML: (props) => (
      <span data-wiki-name={props.inlineContent.props.name}>
        {props.inlineContent.props.name}
      </span>
    ),
  },
);

export const kitabiSchema = BlockNoteSchema.create().extend({
  inlineContentSpecs: {
    wikiLink: wikiLinkSpec,
  },
});

export function WikiToken({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const { resolver } = useWikiResolver();
  const openEntity = useUI((state) => state.openEntity);
  const entity: ResolvedEntity | undefined = resolveName(resolver, name);

  return (
    <Tip
      content={
        entity
          ? `${entityKindLabel(entity.kind)} · ${entity.name}`
          : `Missing · no character, note, or storyline named “${name}”`
      }
      side="top"
    >
      <button
        type="button"
        className={
          entity
            ? `wiki-token is-live ${className ?? ""}`
            : `wiki-token is-broken ${className ?? ""}`
        }
        onClick={() => {
          if (entity) openEntity(entity.kind, entity.id);
        }}
      >
        {name}
      </button>
    </Tip>
  );
}

export function WikiRichText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const parts = useMemo(() => {
    const result: Array<{ text: string; token?: string }> = [];
    const pattern = /\[\[([^\]\n]+?)\]\]/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result.push({ text: text.slice(lastIndex, match.index) });
      }
      result.push({ text: match[0], token: match[1].trim() });
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) result.push({ text: text.slice(lastIndex) });
    return result;
  }, [text]);

  return (
    <span className={`wiki-rich ${className ?? ""}`}>
      {parts.map((part, index) =>
        part.token ? (
          <WikiToken key={`${part.token}-${index}`} name={part.token} />
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </span>
  );
}
