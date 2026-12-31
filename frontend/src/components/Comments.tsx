import { useState } from "react";
import { Link } from "react-router";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { SendHorizontal, Trash2 } from "lucide-react";
import type { Post } from "../data/types";
import { useStore } from "../state/store";
import { errorMessage } from "../lib/api";
import { relativeTime } from "../lib/util";
import { EASE } from "../motion/tokens";
import { MentionInput, MentionText } from "./Mentions";
import { useToast } from "./Toast";
import { Avatar, IconButton } from "./ui";
import s from "./Comments.module.css";

/** A post's comments and the box to add one. `latest` shows only that many of the newest. */
export function Comments({ post, inputId, latest }: { post: Post; inputId: string; latest?: number }) {
  const { userById, comment, deleteComment, me } = useStore();
  const toast = useToast();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const shown = latest ? post.comments.slice(-latest) : post.comments;

  const submit = () => {
    if (!text.trim() || sending) return;
    setSending(true);
    comment(post.id, text.trim())
      .then(() => setText(""))
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setSending(false));
  };

  return (
    <div className={s.wrap}>
      {post.comments.length === 0 && <p className={s.none}>No comments yet. Say something nice.</p>}
      <ul className={s.comments}>
        <AnimatePresence initial={false}>
          {shown.map((c) => {
            const u = userById(c.userId);
            return (
              <m.li
                key={c.id}
                className={s.comment}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0, transition: { duration: 0.16, ease: EASE } }}
                transition={{ duration: 0.24, ease: EASE }}
              >
                <div className={s.commentInner}>
                  <Avatar user={u} size={36} link />
                  <div className={s.commentBody}>
                    <p className={s.commentMeta}>
                      <Link to={`/u/${u.handle}`} className={`reach ${s.commentName}`}>
                        {u.name}
                      </Link>
                      <span className="muted">{relativeTime(c.createdAt)}</span>
                      {(c.userId === me.id || me.isAdmin) && (
                        <IconButton
                          icon={Trash2}
                          size={16}
                          label="Delete comment"
                          className={s.commentDelete}
                          onClick={() => deleteComment(post.id, c.id).catch((err) => toast(errorMessage(err)))}
                        />
                      )}
                    </p>
                    <p>
                      <MentionText text={c.text} />
                    </p>
                  </div>
                </div>
              </m.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <form
        className={s.composer}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Avatar user={me} size={36} />
        <MentionInput id={inputId} value={text} onChange={setText} label="Write a comment" placeholder="Add a comment…" onSubmit={submit} placement="above" />
        <IconButton icon={SendHorizontal} label="Post comment" variant={text.trim() ? "primary" : "secondary"} type="submit" disabled={!text.trim() || sending} />
      </form>
    </div>
  );
}
