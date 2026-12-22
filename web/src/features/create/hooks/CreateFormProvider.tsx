import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { readStored, writeStored } from "../../../storage";

/** What the feed's placeholder run needs while the router answers: the run's size and shape. */
export interface RoutingState {
  prompt: string;
  /** How many results the run will make. */
  count: number;
  /** Width over height of each result. */
  ratio: number;
}

interface StoredForm {
  workflowId: string | null;
  /** Per workflow, the raw remembered values; validated against the workflow when read. */
  values: Record<string, Record<string, unknown>>;
  /** Whether Auto routing should use a workflow's quick-draft variant, where it has one. */
  quickDraft: boolean;
  /** Whether Create asks the server to enhance the prompt, for workflows that support it. */
  enhance: boolean;
}

const KEY = "comfy.createForm";
const SAVE_DELAY_MS = 300;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validate(raw: unknown): StoredForm | undefined {
  if (!isRecord(raw)) return undefined;
  const values: StoredForm["values"] = {};
  if (isRecord(raw.values)) {
    for (const [id, entry] of Object.entries(raw.values)) {
      // A new visit starts with an empty prompt; the other settings are remembered.
      // shortcut: assumes the prompt param is named "prompt" (as splitParams prefers), upgrade if manifests differ.
      if (isRecord(entry))
        values[id] = Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "prompt"));
    }
  }
  return {
    workflowId: typeof raw.workflowId === "string" ? raw.workflowId : null,
    values,
    quickDraft: raw.quickDraft === true,
    enhance: raw.enhance === true,
  };
}

interface CreateFormState {
  workflowId: string | null;
  rememberedValues: (workflowId: string) => Record<string, unknown> | undefined;
  selectWorkflow: (workflowId: string) => void;
  setValue: (workflowId: string, paramId: string, value: unknown) => void;
  /**
   * Replaces a workflow's remembered values and selects it ("reuse settings", Edit, a preset).
   * Pins the choice, so Auto routing leaves it alone for the next Create, unless `pin` is false.
   */
  replaceValues: (workflowId: string, values: Record<string, unknown>, pin?: boolean) => void;
  /** True while the selected workflow was chosen by the person and Auto must not change it. */
  pinned: boolean;
  unpin: () => void;
  quickDraft: boolean;
  setQuickDraft: (quickDraft: boolean) => void;
  enhance: boolean;
  setEnhance: (enhance: boolean) => void;
  /** Stored picture ids attached from the prompt bar; they go to whichever workflow is chosen. */
  attachments: string[];
  setAttachments: (ids: string[]) => void;
  /** The prompt being routed right now (null otherwise), shown in the feed as a placeholder run. */
  routing: RoutingState | null;
  setRouting: (routing: RoutingState | null) => void;
  /**
   * Per workflow, LoRAs the person removed since its prompt started, so a trigger word does not
   * add them back. Memory for this visit only (never saved); read and changed outside render.
   */
  dismissedModifiers: Map<string, Set<string>>;
}

const CreateFormContext = createContext<CreateFormState | null>(null);

/** Lives above the router so the prompt and settings survive moving between screens. */
export function CreateFormProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<StoredForm>(
    () =>
      readStored(KEY, validate) ?? {
        workflowId: null,
        values: {},
        quickDraft: false,
        enhance: false,
      },
  );
  const [pinned, setPinned] = useState(false);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [routing, setRouting] = useState<RoutingState | null>(null);
  const [dismissedModifiers] = useState(() => new Map<string, Set<string>>());

  useEffect(() => {
    const timer = setTimeout(() => writeStored(KEY, form), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [form]);

  const selectWorkflow = useCallback((workflowId: string) => {
    setForm((current) => ({ ...current, workflowId }));
  }, []);

  const setValue = useCallback((workflowId: string, paramId: string, value: unknown) => {
    setForm((current) => ({
      ...current,
      values: {
        ...current.values,
        [workflowId]: { ...current.values[workflowId], [paramId]: value },
      },
    }));
  }, []);

  const replaceValues = useCallback(
    (workflowId: string, values: Record<string, unknown>, pin = true) => {
      setForm((current) => ({
        ...current,
        workflowId,
        values: { ...current.values, [workflowId]: values },
      }));
      setPinned(pin);
    },
    [],
  );

  const unpin = useCallback(() => setPinned(false), []);
  const setQuickDraft = useCallback((quickDraft: boolean) => {
    setForm((current) => ({ ...current, quickDraft }));
  }, []);
  const setEnhance = useCallback((enhance: boolean) => {
    setForm((current) => ({ ...current, enhance }));
  }, []);

  const state = useMemo<CreateFormState>(
    () => ({
      workflowId: form.workflowId,
      rememberedValues: (workflowId) => form.values[workflowId],
      selectWorkflow,
      setValue,
      replaceValues,
      pinned,
      unpin,
      quickDraft: form.quickDraft,
      setQuickDraft,
      enhance: form.enhance,
      setEnhance,
      attachments,
      setAttachments,
      routing,
      setRouting,
      dismissedModifiers,
    }),
    [
      form,
      pinned,
      attachments,
      routing,
      selectWorkflow,
      setValue,
      replaceValues,
      unpin,
      setQuickDraft,
      setEnhance,
      dismissedModifiers,
    ],
  );

  return <CreateFormContext.Provider value={state}>{children}</CreateFormContext.Provider>;
}

export function useCreateFormState(): CreateFormState {
  const state = useContext(CreateFormContext);
  if (!state) throw new Error("useCreateFormState must be used inside CreateFormProvider");
  return state;
}
