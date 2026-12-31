import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { Post, PostKind } from "../data/types";
import { useStore } from "../state/store";
import { TopBar } from "./AppShell";
import { useToast } from "./Toast";

/**
 * Log flows open in edit mode with `?edit=<post id>`. This waits for the post,
 * checks it is the viewer's own and of the right kind, then renders the flow.
 */
export function EditGate({ kind, children }: { kind: PostKind; children: (post: Post | null) => ReactNode }) {
  const [params] = useSearchParams();
  const editId = params.get("edit");
  const { state, me, fetchPost } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const cached = editId ? state.posts.find((p) => p.id === editId) : undefined;
  const [post, setPost] = useState<Post | null | undefined>(editId ? cached : null);

  useEffect(() => {
    if (!editId) return setPost(null);
    let live = true;
    fetchPost(editId).then((p) => {
      if (!live) return;
      if (!p || p.userId !== me.id || p.kind !== kind) {
        toast("You can only edit your own posts");
        navigate(-1);
        return;
      }
      setPost((prev) => prev ?? p);
    });
    return () => {
      live = false;
    };
    // fetchPost changes with every store update; this runs once per id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, kind]);

  if (editId && !post) return <TopBar title="Edit post" back />;
  // Remount when switching between new and edit so the form state resets.
  return <div key={post?.id ?? "new"} style={{ display: "contents" }}>{children(post ?? null)}</div>;
}
