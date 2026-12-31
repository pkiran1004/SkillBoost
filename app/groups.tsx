"use client";
import { useState } from "react";
import { Field, Row } from "./shared";
export function Groups({ ctx: c }: { ctx: Row }) {
  const [draft, set] = useState<Row>({});
  const g = c.groups?.find((x: Row) => x.id === c.gid);
  if (!c.gid)
    return (
      <div className="stack">
        <form
          className="panel stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await c.act("group", draft)) set({});
          }}
        >
          <h2>Private study group</h2>
          <Field label="Group name" k="name" d={draft} set={set} required />
          <Field label="Shared target" k="goal" d={draft} set={set} required />
          <button className="primary">Create group</button>
        </form>
        {c.groups?.map((x: Row) => (
          <button
            className="panel"
            key={x.id}
            onClick={() => c.go("/groups/" + x.id)}
          >
            {x.name} · {x.goal}
          </button>
        ))}
      </div>
    );
  if (!g)
    return <button onClick={() => c.go("/groups")}>Back to groups</button>;
  const owner = c.me.id === g.owner;
  return (
    <div className="stack">
      <div className="panel stack">
        <h2>{g.name}</h2>
        <p>{g.goal}</p>
        <small>
          Members can read and edit all group notes. Removing a follower does
          not remove group membership.
        </small>
        {owner && (
          <button
            className="soft"
            onClick={() => {
              const handle = prompt("Add an approved follower by username");
              if (handle) c.act("member", { gid: g.id, handle });
            }}
          >
            Add member
          </button>
        )}
        {c.members?.map((m: Row) => (
          <div className="row" key={m.id}>
            @{m.handle}
            {m.id !== g.owner && (owner || m.id === c.me.id) && (
              <button
                onClick={async () => {
                  if (
                    confirm(
                      "Remove membership? Shared notes remain in the group.",
                    ) &&
                    (await c.act("kick", { gid: g.id, handle: m.handle })) &&
                    !owner
                  )
                    c.go("/groups");
                }}
              >
                {owner ? "Remove" : "Leave"}
              </button>
            )}
          </div>
        ))}
      </div>
      <form
        className="panel stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await c.act("document", { ...draft, gid: g.id })) set({});
        }}
      >
        <Field
          label="Shared note title"
          k="title"
          d={draft}
          set={set}
          required
        />
        <Field
          label="Content visible to everyone in this group"
          k="body"
          d={draft}
          set={set}
          area
          required
        />
        <button className="primary">
          {draft.id ? "Update shared note" : "Add shared note"}
        </button>
        {draft.id && (
          <button type="button" onClick={() => set({})}>
            Cancel edit
          </button>
        )}
      </form>
      {c.docs?.map((x: Row) => (
        <section className="panel stack" key={x.id}>
          <h2>{x.title}</h2>
          <p className="whitespace-pre-wrap">{x.body}</p>
          <button
            onClick={() => {
              set(x);
              scrollTo(0, 0);
            }}
          >
            Edit revision {x.rev}
          </button>
          {(owner || x.author === c.me.id) && (
            <button
              onClick={() =>
                confirm("Delete shared note?") &&
                c.act("removeDoc", { id: x.id, gid: g.id })
              }
            >
              Delete
            </button>
          )}
        </section>
      ))}
    </div>
  );
}
