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

interface StoredForm {
  workflowId: string | null;
  /** Per workflow, the raw remembered values; validated against the workflow when read. */
  values: Record<string, Record<string, unknown>>;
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
  return { workflowId: typeof raw.workflowId === "string" ? raw.workflowId : null, values };
}

interface CreateFormState {
  workflowId: string | null;
  rememberedValues: (workflowId: string) => Record<string, unknown> | undefined;
  selectWorkflow: (workflowId: string) => void;
  setValue: (workflowId: string, paramId: string, value: unknown) => void;
  /** Replaces a workflow's remembered values and selects it ("reuse settings"). */
  replaceValues: (workflowId: string, values: Record<string, unknown>) => void;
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
    () => readStored(KEY, validate) ?? { workflowId: null, values: {} },
  );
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

  const replaceValues = useCallback((workflowId: string, values: Record<string, unknown>) => {
    setForm((current) => ({ workflowId, values: { ...current.values, [workflowId]: values } }));
  }, []);

  const state = useMemo<CreateFormState>(
    () => ({
      workflowId: form.workflowId,
      rememberedValues: (workflowId) => form.values[workflowId],
      selectWorkflow,
      setValue,
      replaceValues,
      dismissedModifiers,
    }),
    [form, selectWorkflow, setValue, replaceValues, dismissedModifiers],
  );

  return <CreateFormContext.Provider value={state}>{children}</CreateFormContext.Provider>;
}

export function useCreateFormState(): CreateFormState {
  const state = useContext(CreateFormContext);
  if (!state) throw new Error("useCreateFormState must be used inside CreateFormProvider");
  return state;
}
