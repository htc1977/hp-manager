import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { EditorFormat } from '@hp/shared';
import {
  addComposerChild$,
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CreateLink,
  ListsToggle,
  MDXEditor,
  Select,
  lexical,
  rootEditor$,
  useCellValue,
  UndoRedo,
  headingsPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  toolbarPlugin,
  type MDXEditorMethods,
  type RealmPlugin,
  type ToMarkdownOptions,
  type Translation,
} from '@mdxeditor/editor';
import '@mdxeditor/editor/style.css';
import './editor.css';
import { changeContent, contentToSave, openContent } from './editor-content';
import { editorSupports } from './editor-markdown';
import { HEADING_LEVELS, editorPlugin, isAllowedLink } from './editor-plugin';
import { germanTranslation } from './editor-translation';
import {
  MarkdownFallback,
  TooLong,
  type EditorFieldProps,
  type InsertItem,
} from './MarkdownFallback';

const TO_MARKDOWN: ToMarkdownOptions = {
  bullet: '-',
  emphasis: '*',
  strong: '*',
  listItemIndent: 'one',
  // Reines Markdown: ohne die Erweiterungen von MDXEditor bleiben „=“ und „~“ unmaskiert.
  extensions: [],
};

const NO_INSERTS: readonly InsertItem[] = [];
const InsertContext = createContext<readonly InsertItem[]>(NO_INSERTS);

/** Fügt einen festen Text an der Schreibmarke ein, ohne Schreibmarke am Ende. */
function InsertMenu() {
  const items = useContext(InsertContext);
  const editor = useCellValue(rootEditor$);
  if (items.length === 0) return null;
  return (
    <Select
      value=""
      placeholder="Platzhalter"
      triggerTitle="Platzhalter einfügen"
      disabled={!editor}
      items={items.map((item) => ({
        value: item.value,
        label: (
          <span className="editor-insert-item">
            <span>{item.label}</span> <code>{item.value}</code>
          </span>
        ),
      }))}
      onChange={(value) => {
        if (!editor || !value) return;
        editor.update(
          () => {
            let selection = lexical.$getSelection();
            if (!lexical.$isRangeSelection(selection)) {
              selection = lexical.$getRoot().selectEnd();
            }
            selection.insertText(value);
          },
          { onUpdate: () => editor.focus() },
        );
      }}
    />
  );
}

function buildPlugins(
  formats: readonly EditorFormat[],
  compact: boolean,
  onReady: () => void,
): RealmPlugin[] {
  const has = (format: EditorFormat) => formats.includes(format);
  const toggles: ('Bold' | 'Italic')[] = [];
  if (has('fett')) toggles.push('Bold');
  if (has('kursiv')) toggles.push('Italic');
  // Die Plugins für Überschriften, Listen und Links bleiben aktiv, damit Bestand erhalten bleibt.
  return [
    headingsPlugin({ allowedHeadingLevels: has('ueberschriften') ? HEADING_LEVELS : [] }),
    listsPlugin(),
    linkPlugin({ disableAutoLink: true, validateUrl: isAllowedLink }),
    ...(has('links') ? [linkDialogPlugin({ showLinkTitleField: false })] : []),
    toolbarPlugin({
      toolbarContents: () => (
        <>
          {compact ? null : <UndoRedo />}
          {has('ueberschriften') ? <BlockTypeSelect /> : null}
          {toggles.length > 0 ? <BoldItalicUnderlineToggles options={toggles} /> : null}
          {has('listen') ? <ListsToggle options={['bullet', 'number']} /> : null}
          {has('links') ? <CreateLink /> : null}
          <InsertMenu />
        </>
      ),
    }),
    editorPlugin(formats),
    {
      init: (realm) =>
        realm.pub(addComposerChild$, function Ready() {
          useEffect(onReady, []);
          return null;
        }),
    },
  ];
}

export default function RichMarkdownEditor({
  initial,
  formats,
  maxLength,
  label,
  compact = false,
  acceptedProposal,
  inserts,
  onChange,
}: EditorFieldProps & {
  initial: string;
  formats: readonly EditorFormat[];
}) {
  const [failed, setFailed] = useState(() => !editorSupports(initial));
  const [content, setContent] = useState(initial);
  const state = useRef(openContent(initial));
  const editor = useRef<MDXEditorMethods>(null);
  const [plugins] = useState(() =>
    buildPlugins(formats, compact, () => {
      const normalized = editor.current?.getMarkdown();
      if (normalized !== undefined) state.current = changeContent(state.current, normalized, true);
    }),
  );

  const translation = useMemo<Translation>(
    () =>
      label === undefined
        ? germanTranslation
        : (key, fallback, values) =>
            key === 'contentArea.editableMarkdown'
              ? label
              : germanTranslation(key, fallback, values),
    [label],
  );

  if (failed) {
    return (
      <MarkdownFallback
        initial={content}
        onChange={onChange}
        maxLength={maxLength}
        label={label}
        compact={compact}
        acceptedProposal={acceptedProposal}
        inserts={inserts}
        hint="Dieser Inhalt enthält Formatierung, die der Editor nicht darstellen kann. Er lässt sich hier als Markdown bearbeiten."
      />
    );
  }

  return (
    <>
      <div
        className="editor-frame"
        // Der Link-Dialog liegt außerhalb des Formulars, sein Absenden erreicht es über React trotzdem.
        onSubmit={(event) => event.stopPropagation()}
      >
        <InsertContext.Provider value={inserts ?? NO_INSERTS}>
          <MDXEditor
            ref={editor}
            markdown={initial}
            plugins={plugins}
            className="hp-editor"
            contentEditableClassName="markdown editor-content"
            toMarkdownOptions={TO_MARKDOWN}
            translation={translation}
            suppressHtmlProcessing
            onError={() => setFailed(true)}
            onChange={(markdown, initialNormalize) => {
              state.current = changeContent(state.current, markdown, initialNormalize);
              const next = contentToSave(state.current);
              setContent(next);
              onChange?.(next);
            }}
          />
        </InsertContext.Provider>
        {/* Eine Textarea statt eines versteckten Inputs, damit Zeilenumbrüche erhalten bleiben. */}
        <textarea name="content" value={content} readOnly hidden />
      </div>
      <TooLong content={content} maxLength={maxLength} acceptedProposal={acceptedProposal} />
    </>
  );
}
