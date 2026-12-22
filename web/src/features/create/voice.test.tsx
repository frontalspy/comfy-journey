// @vitest-environment jsdom
import type { PublicParam, PublicWorkflow, WorkflowKind } from "@comfy/shared";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { comfyApi } from "../../api/comfyApi";
import { hasVoice } from "./attachments";
import { AudioParam } from "./components/params/AudioParam";
import { carryValues, valuesForSubmit } from "./formValues";
import { firstWorkflowOfMode, voiceMaker, voiceUser } from "./mediaMode";

vi.mock("../../components/Toasts", () => ({ useToast: () => ({ notify: vi.fn() }) }));
vi.mock("../../api/comfyApi", () => ({
  comfyApi: { uploadImage: vi.fn(), fileUrl: (id: string) => `/api/images/${id}/file` },
}));
afterEach(cleanup);

const prompt: PublicParam = {
  id: "prompt",
  label: "Prompt",
  type: "text",
  default: "",
  multiline: true,
  advanced: false,
};
const voice: Extract<PublicParam, { type: "audio" }> = {
  id: "voice",
  label: "Voice clip",
  type: "audio",
  default: null,
  advanced: false,
};

const workflow = (id: string, kind: WorkflowKind, params: PublicParam[]): PublicWorkflow => ({
  id,
  name: id,
  description: "",
  kind,
  nsfw: false,
  params,
  available: true,
  unavailableReason: null,
});

const speech = workflow("alpha-voice", "t2a", [prompt, voice]);
const silent = workflow("beta", "t2v", [prompt]);
const video = workflow("gamma", "t2v", [prompt, voice]);
const all = [speech, silent, video];

describe("voice workflows", () => {
  it("are never the default video workflow, and the clip goes to one that takes it", () => {
    expect(firstWorkflowOfMode(all, "video")?.id).toBe("beta");
    expect(voiceMaker(all)?.id).toBe("alpha-voice");
    expect(voiceUser(all)?.id).toBe("gamma");
  });

  it("carry the clip across but never the text", () => {
    const carried = carryValues(video, { prompt: "a long scene", voice: "clip-1" }, speech, {});
    expect(carried).toEqual({ prompt: "", voice: "clip-1" });
    expect(carryValues(video, { prompt: "a scene", voice: null }, silent, {})).toEqual({
      prompt: "a scene",
    });
  });

  it("send no empty voice and know when one is chosen", () => {
    expect(valuesForSubmit(video, { prompt: "p", voice: null })).toEqual({ prompt: "p" });
    expect(hasVoice(video, { voice: null })).toBe(false);
    expect(hasVoice(video, { voice: "clip-1" })).toBe(true);
    expect(hasVoice(silent, { voice: "clip-1" })).toBe(false);
  });
});

describe("AudioParam", () => {
  it("uploads a clip, then offers to play and remove it", async () => {
    vi.mocked(comfyApi.uploadImage).mockResolvedValue({ id: "clip-1" } as never);
    const onChange = vi.fn();
    const view = render(<AudioParam param={voice} value={null} onChange={onChange} />);
    const file = new File(["RIFF"], "me.wav", { type: "audio/wav" });
    fireEvent.change(screen.getByLabelText("Add voice clip"), { target: { files: [file] } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("clip-1"));

    view.rerender(<AudioParam param={voice} value="clip-1" onChange={onChange} />);
    expect(view.container.querySelector("audio")?.getAttribute("src")).toBe(
      "/api/images/clip-1/file",
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove voice clip" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});
