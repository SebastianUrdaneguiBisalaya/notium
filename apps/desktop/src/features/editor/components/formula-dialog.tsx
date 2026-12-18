import type { Editor } from "@tiptap/core";
import { useState } from "react";
import type { FormEvent } from "react";
import { useStore } from "zustand";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Input } from "@notium/ui/components/input";
import type { Formula, SlashStore } from "../slash/store";

interface FormulaFormProps {
  editor: Editor;
  formula: Formula;
  onClose(): void;
}

function FormulaForm({ editor, formula, onClose }: FormulaFormProps) {
  const t = useTranslation();
  const [latex, setLatex] = useState(formula.latex);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const value = latex.trim();
    if (!value) return;
    const options = { latex: value, pos: formula.pos };
    const chain = editor.chain().focus();
    if (formula.kind === "inline") {
      if (formula.pos === undefined) chain.insertInlineMath(options).run();
      else chain.updateInlineMath(options).run();
    } else if (formula.pos === undefined) {
      chain.insertBlockMath(options).run();
    } else {
      chain.updateBlockMath(options).run();
    }
    onClose();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Input
        aria-label={t("editor.formula")}
        placeholder="E = mc^2"
        value={latex}
        onChange={(event) => setLatex(event.target.value)}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("library.cancel")}
        </Button>
        <Button type="submit" disabled={!latex.trim()}>
          {t("library.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Creates or edits a LaTeX formula. */
export function FormulaDialog({ editor, store }: { editor: Editor; store: SlashStore }) {
  const t = useTranslation();
  const formula = useStore(store, (state) => state.formula);
  if (!formula) return null;
  const close = () => store.setState({ formula: null });

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("editor.formula")}</DialogTitle>
        </DialogHeader>
        <FormulaForm editor={editor} formula={formula} onClose={close} />
      </DialogContent>
    </Dialog>
  );
}
