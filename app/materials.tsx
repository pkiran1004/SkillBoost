"use client";
import { useEffect, useRef, useState } from "react";
import {
  Download,
  FileText,
  Link2,
  UploadCloud,
  Layers,
  Lock,
  Trash2,
  Pencil,
  ChevronLeft,
} from "lucide-react";
import { Preview } from "./preview";
import { DocumentTools } from "./study";
import { api, Row, notice } from "./shared";
import { extract, type Draft } from "../lib/extract";
import { readApiResponse } from "../lib/api-response";
const audiences: Record<string, string> = {
  me: "Only me",
  followers: "Followers only",
  public: "All members",
};
const size = (n: number) =>
  n < 1048576 ? Math.ceil(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB";
export function Materials({ ctx, uuid }: { ctx: Row; uuid?: string }) {
  const { me, go, domains } = ctx;
  const [tab, switchTab] = useState("");
  const direct = ["upload", "convert"].includes(uuid || "");
  const target = direct ? undefined : uuid;
  const [items, list] = useState<Row[]>([]),
    [search, find] = useState(""),
    [domain, filter] = useState(""),
    [mine, own] = useState(false),
    [used, usage] = useState(0),
    [next, cursor] = useState(0);
  const [mode, view] = useState(direct ? "upload" : "browse"),
    [d, set] = useState<Row>({
      title: "",
      domain: "",
      subject: "",
      audience: "me",
      convert: uuid === "convert",
    }),
    [file, pick] = useState<File>(),
    [error, fail] = useState(""),
    [busy, status] = useState("");
  const [ocr, scan] = useState(false);
  const [cards, drafts] = useState<Draft[]>([]),
    [skip, skipped] = useState<number[]>([]),
    [range, pages] = useState([1, 10]);
  const seq = useRef(0);
  const [loading, loadingSet] = useState(true);
  const active = domains.filter((x: Row) => x.active);
  const selected = cards.filter((x) => x.selected);
  function show(m: string, row: Row = {}) {
    seq.current++;
    view(m);
    set(row);
    fail("");
    status("");
    pick(undefined);
    drafts([]);
    skipped([]);
    scan(false);
    pages([1, 10]);
    window.scrollTo(0, 0);
  }
  async function run(message: string, fn: () => Promise<void>) {
    fail("");
    status(message);
    try {
      await fn();
    } catch (e: any) {
      fail(e.message || "Please try again.");
    } finally {
      status("");
    }
  }
  useEffect(() => {
    if (mode !== "browse") return;
    loadingSet(true);
    const ticket = ++seq.current;
    let stopped = false;
    const timer = setTimeout(async () => {
      try {
        const r = await api("materials", {
          uuid: target,
          tab,
          domain: Number(domain),
          search,
          mine,
        });
        if (!stopped && seq.current === ticket) {
          list(r.items);
          cursor(r.next);
          usage(r.used);
          fail("");
        }
      } catch (e: any) {
        if (!stopped && seq.current === ticket) {
          list([]);
          fail(e.message);
        }
      } finally {
        if (!stopped && seq.current === ticket) loadingSet(false);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      stopped = true;
    };
  }, [target, tab, domain, search, mine, mode, domains]);
  function choose(f?: File) {
    fail("");
    pick(undefined);
    if (!f) return;
    if (!/\.(pdf|txt|md)$/i.test(f.name) || !f.size || f.size > 5242880) {
      fail("Choose a PDF, TXT or MD file up to 5 MB.");
      return;
    }
    pick(f);
    set({ ...d, title: f.name.replace(/\.[^.]+$/, "").slice(0, 120) });
  }
  async function download(row: Row) {
    const { url } = await api("download", { uuid: row.uuid });
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok)
      throw Error("Download unavailable. Refresh and check access.");
    return response;
  }
  function save() {
    run("Saving material…", async () => {
      if (d.uuid) await api("editMaterial", { ...d, domain: Number(d.domain) });
      else {
        if (!file) throw Error("Select a file first.");
        const form = new FormData();
        form.append("file", file);
        form.append("downloadable", String(d.downloadable !== false));
        form.append("watermark", String(!!d.watermark));
        for (const k of ["title", "subject", "domain", "audience"])
          form.append(k, d[k] || "");
        const response = await fetch("/api/materials", {
          method: "POST",
          body: form,
        });
        const result = await readApiResponse(response);
        find("");
        filter("");
        own(true);
        switchTab("");
        if (d.convert) {
          show("convert", {
            ...d,
            uuid: result.uuid,
            rev: 1,
            extension: file.name.split(".").pop()?.toLowerCase(),
          });
          return;
        }
      }
      if (direct) go("/materials");
      else show("browse");
      notice("Material saved");
    });
  }
  function update(i: number, value: Partial<Draft>) {
    drafts(cards.map((c, j) => (i === j ? { ...c, ...value } : c)));
  }
  return (
    <div className="stack materials" aria-busy={!!busy}>
      {(mode !== "browse" || uuid) && (
        <button
          disabled={!!busy}
          onClick={() => {
            if (cards.length && !confirm("Discard unsaved card edits?")) return;
            if (direct || mode === "browse") go("/materials");
            else show("browse");
          }}
        >
          <ChevronLeft />
          Back to materials
        </button>
      )}
      {error && (
        <p className="panel warning" role="alert">
          {error}
        </p>
      )}
      {busy && (
        <p className="soft" role="status">
          {busy}
        </p>
      )}
      {mode === "preview" && <Preview file={d} />}
      {mode === "browse" && (
        <>
          {!uuid && (
            <>
              <section className="panel stack">
                <div className="row">
                  <div>
                    <h2>Study materials</h2>
                    <small>{size(used)} of 100 MB used</small>
                  </div>
                  <button
                    className="primary"
                    onClick={() =>
                      show("upload", {
                        domain: "",
                        audience: "me",
                        subject: "",
                        title: "",
                        convert: false,
                      })
                    }
                  >
                    <UploadCloud /> Upload
                  </button>
                </div>
                <div className="tabs">
                  {["All materials", "My uploads", "Bookmarks", "History"].map(
                    (x, i) => (
                      <button
                        key={x}
                        className={
                          (
                            i < 2
                              ? !tab && mine === !!i
                              : tab === (i === 2 ? "stars" : "history")
                          )
                            ? "chosen"
                            : ""
                        }
                        onClick={() => {
                          own(i === 1);
                          switchTab(
                            i === 2 ? "stars" : i === 3 ? "history" : "",
                          );
                        }}
                      >
                        {x}
                      </button>
                    ),
                  )}
                </div>
                <div className="grid2">
                  <input
                    type="search"
                    value={search}
                    maxLength={80}
                    aria-label="Search materials"
                    placeholder="Search materials"
                    onChange={(e) => find(e.target.value)}
                  />
                  <select
                    aria-label="Filter materials by category"
                    value={domain}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">All categories</option>
                    {domains.map((x: Row) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </div>
              </section>
            </>
          )}
          {loading && <p role="status">Loading materials…</p>}
          {!loading && !items.length && !error && (
            <div className="panel stack">
              <FileText />
              <h3>
                {uuid
                  ? "No accessible material at this link"
                  : "No materials found"}
              </h3>
              <p>
                {uuid
                  ? "Check the link or request access from the author."
                  : "Upload your first handout, or try a different category."}
              </p>
            </div>
          )}
          {!loading &&
            items.map((r) => (
              <article key={r.uuid} className="panel stack">
                <div className="row">
                  <span className="badge soft">
                    <FileText />
                    {r.extension.toUpperCase()} · {size(r.bytes)}
                  </span>
                  <small>{audiences[r.audience]}</small>
                </div>
                <div>
                  <h2>{r.title}</h2>
                  <p>
                    {r.category}
                    {r.subject ? " · " + r.subject : ""}
                  </p>
                  <small>
                    @{r.handle} · {r.created.slice(0, 10)}
                  </small>
                </div>
                <div className="actions">
                  <button
                    onClick={() =>
                      run("Updating…", async () => {
                        await api("bookmarkFile", { uuid: r.uuid });
                        list(
                          items
                            .map((i) =>
                              i.id === r.id ? { ...i, starred: !i.starred } : i,
                            )
                            .filter((i) => tab !== "stars" || i.starred),
                        );
                      })
                    }
                  >
                    {r.starred ? "Unbookmark" : "Bookmark"}
                  </button>
                  {r.owner === me.id || r.downloadable ? (
                    <>
                      <button onClick={() => show("preview", r)}>
                        Preview
                      </button>
                      <button
                        className="primary"
                        disabled={!!busy}
                        onClick={() =>
                          run("Downloading…", async () => {
                            const a = document.createElement("a");
                            a.href = URL.createObjectURL(
                              await (await download(r)).blob(),
                            );
                            a.download =
                              r.title.replace(/[^\p{L}\p{N} _-]/gu, "_") +
                              "." +
                              r.extension;
                            a.click();
                            setTimeout(
                              () => URL.revokeObjectURL(a.href),
                              60000,
                            );
                          })
                        }
                      >
                        <Download />
                        Download
                      </button>
                    </>
                  ) : (
                    <small>Downloads disabled by author</small>
                  )}
                  {r.opened && <small>Last opened {r.opened}</small>}
                  {r.owner === me.id && (
                    <button className="soft" onClick={() => show("convert", r)}>
                      <Layers />
                      Convert to cards
                    </button>
                  )}
                  {r.audience !== "me" && (
                    <button
                      onClick={() =>
                        run("Copying…", async () => {
                          await navigator.clipboard.writeText(
                            location.origin + "/materials/" + r.uuid,
                          );
                          notice("Link copied. Access rules still apply.");
                        })
                      }
                    >
                      <Link2 />
                      Copy link
                    </button>
                  )}
                  {r.owner === me.id && (
                    <>
                      <button onClick={() => show("upload", r)}>
                        <Pencil />
                        Edit
                      </button>
                      <button
                        onClick={() =>
                          confirm(
                            "Delete this file? Existing downloads and saved notes will remain.",
                          ) &&
                          run("Deleting…", async () => {
                            await api("removeMaterial", r);
                            list(items.filter((i) => i.uuid !== r.uuid));
                            usage(used - r.bytes);
                            notice("File deleted");
                          })
                        }
                      >
                        <Trash2 />
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          {next > 0 && (
            <button
              disabled={!!busy}
              onClick={() =>
                run("Loading…", async () => {
                  const current = seq.current;
                  const r = await api("materials", {
                    search,
                    mine,
                    domain: Number(domain),
                    before: next,
                    tab,
                  });
                  if (current !== seq.current) return;
                  list([...items, ...r.items]);
                  cursor(r.next);
                })
              }
            >
              More files
            </button>
          )}
        </>
      )}
      {mode === "upload" && (
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <h2>{d.uuid ? "Edit material" : "Upload study material"}</h2>
          <label>
            Category
            <select
              aria-label="Category"
              required
              value={d.domain}
              onChange={(e) => set({ ...d, domain: e.target.value })}
            >
              <option value="">Select category</option>
              {active.map((x: Row) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {!d.uuid && (
            <label
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                choose(e.dataTransfer.files[0]);
              }}
            >
              <UploadCloud />
              {file
                ? file.name + " · " + size(file.size)
                : "Choose a file or drop it here"}
              <small>PDF, TXT or MD · 5 MB maximum · up to 200 PDF pages</small>
              <input
                type="file"
                aria-label="Study file"
                accept=".pdf,.txt,.md"
                onChange={(e) => choose(e.target.files?.[0])}
              />
            </label>
          )}
          <label>
            Material title
            <input
              required
              maxLength={120}
              value={d.title}
              onChange={(e) => set({ ...d, title: e.target.value })}
            />
          </label>
          <label>
            Subject or technology
            <input
              placeholder="e.g. Docker"
              maxLength={80}
              value={d.subject}
              onChange={(e) => set({ ...d, subject: e.target.value })}
            />
          </label>
          <label>
            Who can download?
            <select
              value={d.audience}
              onChange={(e) => set({ ...d, audience: e.target.value })}
            >
              {Object.entries(audiences)
                .filter(([k]) => !me.private || k !== "public")
                .map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={d.downloadable === undefined || !!d.downloadable}
              onChange={(e) => set({ ...d, downloadable: e.target.checked })}
            />{" "}
            Allow eligible members to preview and download
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!d.watermark}
              onChange={(e) => set({ ...d, watermark: e.target.checked })}
            />{" "}
            Add the reader’s username to shared PDF copies
          </label>
          <small>
            <Lock />
            {d.audience === "me"
              ? "Only you can open this file."
              : "Share only files you have permission to distribute. Downloaded copies cannot be revoked."}
          </small>
          {!d.uuid && (
            <label>
              <input
                type="checkbox"
                checked={d.convert}
                onChange={(e) => set({ ...d, convert: e.target.checked })}
              />{" "}
              Convert to cards after upload
            </label>
          )}
          <button disabled={!!busy || (!d.uuid && !file)} className="primary">
            {d.uuid
              ? "Save changes"
              : d.convert
                ? "Upload and review pages"
                : "Upload material"}
          </button>
        </form>
      )}
      {mode === "convert" && (
        <section className="panel stack">
          <h2>Turn text into cards</h2>
          <p>{d.title}</p>
          {!cards.length ? (
            <>
              <p>
                Extract text in your browser. Review each excerpt before saving
                private notes. Check names and numbers carefully after OCR.
              </p>
              {d.extension === "pdf" && (
                <div className="grid2">
                  {["First page", "Last page"].map((x, i) => (
                    <label key={x}>
                      {x}
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={range[i] || ""}
                        onChange={(e) =>
                          pages(
                            range.map((v, j) =>
                              i === j ? Number(e.target.value) : v,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
              )}
              {d.extension === "pdf" && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={ocr}
                    onChange={(e) => scan(e.target.checked)}
                  />
                  Read scanned pages with English OCR on this device (up to 10
                  pages per batch)
                </label>
              )}
              <button
                disabled={!!busy}
                className="primary"
                onClick={() =>
                  run("Opening file…", async () => {
                    if (
                      !range.every(Number.isInteger) ||
                      range[0] < 1 ||
                      range[1] < range[0] ||
                      range[1] > 200
                    )
                      throw Error("Enter a valid page range from 1 to 200.");
                    if (ocr && range[1] - range[0] >= 10)
                      throw Error("Choose up to 10 pages per OCR batch.");
                    const r = await extract(
                      await (await download(d)).arrayBuffer(),
                      d.extension,
                      d.title,
                      range[0],
                      range[1],
                      status,
                      ocr,
                    );
                    drafts(r.cards);
                    skipped(r.skipped);
                  })
                }
              >
                Preview cards
              </button>
            </>
          ) : (
            <>
              <strong>
                {selected.length} of {cards.length} selected
              </strong>
              <DocumentTools
                cards={cards}
                tech={d.subject || d.title.slice(0, 80)}
                ctx={ctx}
              />
              {skip.length > 0 && (
                <p>Skipped pages without text — {skip.join(", ")}</p>
              )}
              <div className="actions">
                <button
                  onClick={() =>
                    drafts(
                      cards.map((c) => ({ ...c, selected: !selected.length })),
                    )
                  }
                >
                  {selected.length ? "Clear selection" : "Select all"}
                </button>
                <button
                  onClick={() =>
                    confirm("Discard edits and select pages again?") &&
                    drafts([])
                  }
                >
                  Change pages
                </button>
              </div>
              {cards.map((c, i) => (
                <div key={i} className="stack draft">
                  <label>
                    <input
                      type="checkbox"
                      checked={c.selected}
                      onChange={(e) =>
                        update(i, { selected: e.target.checked })
                      }
                    />{" "}
                    Card {i + 1}
                  </label>
                  <input
                    aria-label={"Card title " + (i + 1)}
                    maxLength={150}
                    value={c.title}
                    onChange={(e) => update(i, { title: e.target.value })}
                  />
                  <textarea
                    aria-label={"Card text " + (i + 1)}
                    maxLength={3500}
                    value={c.body}
                    onChange={(e) => update(i, { body: e.target.value })}
                  />
                </div>
              ))}
              <button
                className="primary"
                disabled={
                  !!busy ||
                  !selected.length ||
                  selected.some((x) => !x.title.trim() || !x.body.trim())
                }
                onClick={() =>
                  run("Saving notes…", async () => {
                    const r = await api("importCards", {
                      uuid: d.uuid,
                      rev: d.rev,
                      cards: selected,
                    });
                    notice(
                      r.count +
                        (r.count === 1
                          ? " private note saved"
                          : " private notes saved"),
                    );
                    go("/notes");
                  })
                }
              >
                Save {selected.length} private{" "}
                {selected.length === 1 ? "card" : "cards"}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
