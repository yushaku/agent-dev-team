import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar;
    exports.isSeq = isSeq;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity = require_identity();
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = visit_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path) {
      if (typeof visitor === "function")
        return visitor(key, node, path);
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version2] = parts;
            if (version2 === "1.1" || version2 === "1.2") {
              this.yaml.version = version2;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version2);
              onError(6, `Unsupported YAML version ${version2}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count: count2, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count2);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity.isAlias(node) || identity.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found2 = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found2 = node;
        }
        if (found2 && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found2);
          if (!data) {
            toJS.toJS(found2, null, ctx);
            data = anchors2.get(found2);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found2, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found2;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count2 = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count2)
            count2 = c;
        }
        return count2;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema: schema2, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema2.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema2[identity.MAP] : Symbol.iterator in Object(value) ? schema2[identity.SEQ] : schema2[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema2, path, value) {
      let v = value;
      for (let i = path.length - 1; i >= 0; --i) {
        const k = path[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema: schema2,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema2) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema2,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema2) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema2)
          copy.schema = schema2;
        copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema2) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key, ...rest] = path;
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key, ...rest] = path;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text4, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text4;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text4.length <= endStep)
        return text4;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text4, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text4[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text4[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text4, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next2 = text4[i + 1];
            if (next2 && next2 !== " " && next2 !== "\n" && next2 !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text4[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text4;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text4;
      if (onFold)
        onFold();
      let res = text4.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold2 = folds[i2];
        const end2 = folds[i2 + 1] || text4.length;
        if (fold2 === 0)
          res = `
${indent}${text4.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold2])
            res += `${text4[fold2]}\\`;
          res += `
${indent}${text4.slice(fold2 + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text4, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text4[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text4[++i];
        } else {
          do {
            ch = text4[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text4[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json.slice(start) : json;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options2) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options2);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log2 = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log2.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema2) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema2);
        if (identity.isNode(value))
          value = value.clone(schema2);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options2) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options2);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema2) {
        super(identity.MAP, schema2);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema2, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema2);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema2.sortMapEntries === "function") {
          map.items.sort(schema2.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema2, obj, ctx) => YAMLMap.YAMLMap.from(schema2, obj, ctx)
    };
    exports.map = map;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema2) {
        super(identity.SEQ, schema2);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema2, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema2);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema2, obj, ctx) => YAMLSeq.YAMLSeq.from(schema2, obj, ctx)
    };
    exports.seq = seq;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema2 = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema2 = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema2, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema2);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema2, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema2, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema2, iterable, ctx) => YAMLOMap.from(schema2, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema2) {
        super(schema2);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema2, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema2);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema2, iterable, ctx) => YAMLSet.from(schema2, iterable, ctx),
      resolve(map, onError) {
        if (identity.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema2 = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema2;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema2 = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema2.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema: schema2, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema2 === "string" && schema2 || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options2) {
      const lines = [];
      let hasDirectives = options2.directives === true;
      if (options2.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify.createStringifyContext(doc, options2);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options2) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options2 === void 0 && replacer) {
          options2 = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options2);
        this.options = opt;
        let { version: version2 } = opt;
        if (options2?._directives) {
          this.directives = options2._directives.atDocument();
          if (this.directives.yaml.explicit)
            version2 = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version: version2 });
        this.setSchema(version2, options2);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options2);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options2) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options2 === void 0 && replacer) {
          options2 = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options2 ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options2 = {}) {
        const k = this.createNode(key, null, options2);
        const v = this.createNode(value, null, options2);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (Collection.isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (Collection.isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version2, options2 = {}) {
        if (typeof version2 === "number")
          version2 = String(version2);
        let opt;
        switch (version2) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version2;
            else
              this.directives = new directives.Directives({ version: version2 });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version2);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options2.schema instanceof Object)
          this.schema = options2.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options2));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count: count2, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count2);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options2 = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options2 && (!Number.isInteger(options2.indent) || Number(options2.indent) <= 0)) {
          const s = JSON.stringify(options2.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options2);
      }
    };
    function assertCollection(contents) {
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count2 = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count2 = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count2);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next: next2, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found2 = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next2?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found2 || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found2)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found2 = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next2 && next2.type !== "space" && next2.type !== "newline" && next2.type !== "comma" && (next2.type !== "scalar" || next2.source !== "")) {
        onError(next2.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next2?.type === "block-map" || next2?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found: found2,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep + cb;
              sep = "";
              break;
            }
            case "newline":
              if (comment)
                sep += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap = fc.start.source === "{";
      const fcName = isMap ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap && !sep && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap && !props.found && ctx.options.strict) {
              if (sep)
                for (const st of sep) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep === " ")
            sep = "\n";
          else if (!prevMoreIndented && sep === "\n")
            sep = "\n\n";
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep === "\n")
            value += "\n";
          else
            sep = "\n";
        } else {
          value += sep + content;
          sep = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep === "\n")
            res += sep;
          else
            sep = "\n";
        } else {
          res += sep + lm;
          sep = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold: fold2, offset } = foldNewline(source, i);
          res += fold2;
          i = offset;
        } else if (ch === "\\") {
          let next2 = source[++i];
          const cc = escapeCodes[next2];
          if (cc)
            res += cc;
          else if (next2 === "\n") {
            next2 = source[i + 1];
            while (next2 === " " || next2 === "	")
              next2 = source[++i + 1];
          } else if (next2 === "\r" && source[i + 1] === "\n") {
            next2 = source[++i + 1];
            while (next2 === " " || next2 === "	")
              next2 = source[++i + 1];
          } else if (next2 === "x" || next2 === "u" || next2 === "U") {
            const length = next2 === "x" ? 2 : next2 === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next2 = source[i + 1];
          while (next2 === " " || next2 === "	")
            next2 = source[++i + 1];
          if (next2 !== "\n" && !(next2 === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold2 = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold2 += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold2)
        fold2 = " ";
      return { fold: fold2, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema2, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema2[identity.SCALAR];
      const matchWithTest = [];
      for (const tag of schema2.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema2.knownTags[tagName];
      if (kt && !kt.collection) {
        schema2.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema2[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema: schema2 }, value, token, onError) {
      const tag = schema2.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema2[identity.SCALAR];
      if (schema2.compat) {
        const compat = schema2.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema2[identity.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options: options2 }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options2.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options2, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options2);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options2 = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options2.version || "1.2" });
        this.options = options2;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep)
        for (const st of sep)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field2, index] of path) {
        const tok = item?.[field2];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path) => {
      const parent = visit.itemAtPath(cst, path.slice(0, -1));
      const field2 = path[path.length - 1][0];
      const coll = parent?.[field2];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path, item, visitor) {
      let ctrl = visitor(item, path);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field2 of ["key", "value"]) {
        const token = item[field2];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path.concat([[field2, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field2 === "key")
            ctrl = ctrl(item, path);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
    }
    exports.visit = visit;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next2 = this.next ?? "stream";
        while (next2 && (incomplete || this.hasChars(1)))
          next2 = yield* this.parseNext(next2);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next2 = this.buffer[indent + offset + 1];
            if (next2 === "\n" || !next2 && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next2) {
        switch (next2) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next2 = this.charAt(1);
            if (this.flowKey || isEmpty(next2) || next2 === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next2 = this.buffer[i2 + 1];
              if (!next2 && !this.atEnd)
                return this.setNext("block-scalar");
              if (next2 === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next2 = this.buffer[i + 1];
            if (isEmpty(next2) || inFlow && flowIndicatorChars.has(next2))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next2 = this.buffer[i + 1];
            if (ch === "\r") {
              if (next2 === "\n") {
                i += 1;
                ch = "\n";
                next2 = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next2 === "#" || inFlow && flowIndicatorChars.has(next2))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep;
          if (scalar.end) {
            sep = scalar.end;
            sep.push(this.sourceToken);
            delete scalar.end;
          } else
            sep = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep = it.sep;
                  sep.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep = fc.end.splice(1, fc.end.length);
            sep.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log2 = require_log();
    var identity = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options2) {
      const prettyErrors = options2.prettyErrors !== false;
      const lineCounter$1 = options2.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options2 = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options2);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options2);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument(source, options2 = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options2);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options2);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse2(src, reviver, options2) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options2 === void 0 && reviver && typeof reviver === "object") {
        options2 = reviver;
      }
      const doc = parseDocument(src, options2);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log2.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options2));
    }
    function stringify(value, replacer, options2) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options2 === void 0 && replacer) {
        options2 = replacer;
      }
      if (typeof options2 === "string")
        options2 = options2.length;
      if (typeof options2 === "number") {
        const indent = Math.round(options2);
        options2 = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options2 ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options2);
      return new Document.Document(value, _replacer, options2).toString(options2);
    }
    exports.parse = parse2;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument;
    exports.stringify = stringify;
  }
});

// ../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "../../node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity.isAlias;
    exports.isCollection = identity.isCollection;
    exports.isDocument = identity.isDocument;
    exports.isMap = identity.isMap;
    exports.isNode = identity.isNode;
    exports.isPair = identity.isPair;
    exports.isScalar = identity.isScalar;
    exports.isSeq = identity.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit.visit;
    exports.visitAsync = visit.visitAsync;
  }
});

// adapters/config-file.ts
var import_yaml = __toESM(require_dist(), 1);
import { readFileSync } from "node:fs";
import { join } from "node:path";

// domain/config.ts
var severities = ["warn", "deny", "off"];
var tierNames = ["fast", "work", "top"];
var reviewedRole = (config, role) => Object.hasOwn(config.roles, role) ? config.roles[role].reviews : void 0;
var checkRoles = (config) => (config.roleOrder ?? Object.keys(config.roles)).filter((role) => reviewedRole(config, role) !== void 0);
var unlistedSkill = (role) => role === "qc" ? "qc" : `team-${role}`;
var defaultConfig = {
  base: "main",
  maxAgents: 3,
  catalog: {},
  tiers: { fast: [], work: [], top: [] },
  roles: {
    builder: { tier: "work", skill: "team-builder" },
    reviewer: { tier: "top", skill: "team-reviewer", reviews: "builder" },
    "support-engineer": { tier: "work", skill: "team-support-engineer" }
  },
  policies: {},
  hooks: {}
};

// domain/events.ts
var eventTypes = [
  "run.started",
  "tickets.planned",
  "gate.opened",
  "gate.resolved",
  "task.dispatched",
  "report.submitted",
  "ticket.integrated",
  "tracker.synced",
  "policy.overridden",
  "retro.finding",
  "feedback.received",
  "feedback.triaged",
  "run.closed"
];
var field = (event, key) => {
  const value = event.data[key];
  return typeof value === "string" ? value : "";
};

// adapters/config-file.ts
var configFile = {
  load: (mainCheckout) => {
    const file = join(mainCheckout, ".team", "config.yaml");
    try {
      const source = readFileSync(file, "utf8");
      return toConfig((0, import_yaml.parse)(source), roleNames(source));
    } catch (error) {
      if (error.code === "ENOENT") {
        return defaultConfig;
      }
      throw new Error(`${file}: ${error.message}`, { cause: error });
    }
  }
};
function roleNames(source) {
  const root = (0, import_yaml.parse)(source, { mapAsMap: true });
  const models = root instanceof Map ? root.get("models") : void 0;
  const roles = models instanceof Map ? models.get("roles") : void 0;
  return roles instanceof Map ? [...roles.keys()].map(String) : [];
}
function toConfig(source, listed) {
  const root = mapping(source, "top level");
  const models = mapping(root.models, "models");
  const everyEntry = entries(models.catalog, "models.catalog", catalogEntry);
  const isEnabled = (alias) => everyEntry[alias].enabled;
  const aliases = (value, key) => {
    const listed2 = texts(value, key);
    const unknown = listed2.find((alias) => !Object.hasOwn(everyEntry, alias));
    if (unknown !== void 0) {
      throw new Error(`${key}: "${unknown}" is not in models.catalog`);
    }
    return listed2;
  };
  const tiers = { ...defaultConfig.tiers, ...entries(models.tiers, "models.tiers", aliases, tierNames) };
  const role = (value, key, id) => {
    const base = Object.hasOwn(defaultConfig.roles, id) ? defaultConfig.roles[id] : void 0;
    const spec = roleSpec(value, key, base, unlistedSkill(id), aliases);
    const outside = spec.prefer?.find((alias) => !tiers[spec.tier].includes(alias));
    if (outside !== void 0) {
      throw new Error(`${key}.prefer: "${outside}" is not in models.tiers.${spec.tier}, the tier of role ${id}`);
    }
    return { ...spec, ...spec.prefer && { prefer: spec.prefer.filter(isEnabled) } };
  };
  const roles = entries(models.roles, "models.roles", role);
  const tracker = trackerConfig(root.tracker);
  return {
    base: text(mapping(root.branches, "branches").base, "branches.base") ?? defaultConfig.base,
    maxAgents: count(mapping(root.flow, "flow").max_concurrent_agents, "flow.max_concurrent_agents") ?? defaultConfig.maxAgents,
    catalog: Object.fromEntries(
      Object.entries(everyEntry).filter(([alias]) => isEnabled(alias)).map(([alias, { entry }]) => [alias, entry])
    ),
    tiers: { fast: tiers.fast.filter(isEnabled), work: tiers.work.filter(isEnabled), top: tiers.top.filter(isEnabled) },
    // The file's order first (`next` suggests its first check), then the defaults it leaves out.
    roles: { ...roles, ...defaultConfig.roles, ...roles },
    ...listed.length > 0 && { roleOrder: [.../* @__PURE__ */ new Set([...listed, ...Object.keys(defaultConfig.roles)])] },
    policies: entries(root.policies, "policies", (value, key) => oneOf(value, key, severities)),
    hooks: entries(root.hooks, "hooks", texts, eventTypes),
    ...tracker && { tracker }
  };
}
function trackerConfig(value) {
  const { type, write, project, create } = mapping(value, "tracker");
  const kind = text(type, "tracker.type");
  const writes = flag(write, "tracker.write");
  if (writes && kind === void 0) {
    throw new Error("tracker.type: missing");
  }
  if (!writes || kind !== "jizen") {
    return;
  }
  const id = text(project, "tracker.project");
  if (!flag(create, "tracker.create")) {
    return {};
  }
  if (id === void 0) {
    throw new Error("tracker.project: missing");
  }
  return { createIn: id };
}
function flag(value, key) {
  if (value !== void 0 && value !== null && typeof value !== "boolean") {
    throw new TypeError(`${key}: expected true or false`);
  }
  return value === true;
}
function catalogEntry(value, key) {
  const { agent, model, effort, enabled = true } = mapping(value, key);
  if (typeof enabled !== "boolean") {
    throw new TypeError(`${key}.enabled: expected true or false`);
  }
  const entry = { agent: text(agent, `${key}.agent`), model: text(model, `${key}.model`), effort: text(effort, `${key}.effort`) };
  if (entry.agent === void 0) {
    throw new Error(`${key}.agent: missing`);
  }
  return { enabled, entry: { agent: entry.agent, ...entry.model && { model: entry.model }, ...entry.effort && { effort: entry.effort } } };
}
function roleSpec(value, key, base, unnamedSkill, aliases) {
  const { tier, skill, prefer, reviews } = mapping(value, key);
  const reviewed = text(reviews, `${key}.reviews`) ?? base?.reviews;
  return {
    tier: oneOf(tier ?? base?.tier, `${key}.tier`, tierNames),
    skill: text(skill, `${key}.skill`) ?? base?.skill ?? unnamedSkill,
    ...prefer !== void 0 && prefer !== null && { prefer: aliases(prefer, `${key}.prefer`) },
    ...reviewed !== void 0 && { reviews: reviewed }
  };
}
function entries(value, key, read, allowed) {
  const pairs = Object.entries(mapping(value, key)).map(([name, item]) => {
    const itemKey = `${key}.${name}`;
    if (allowed && !allowed.includes(name)) {
      throw new Error(`${itemKey}: unknown, expected one of ${allowed.join(", ")}`);
    }
    return [name, read(item, itemKey, name)];
  });
  return Object.fromEntries(pairs);
}
function mapping(value, key) {
  if (value === void 0 || value === null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${key}: expected a mapping`);
  }
  return value;
}
function text(value, key) {
  if (value === void 0 || value === null) {
    return void 0;
  }
  if (typeof value !== "string" || value === "") {
    throw new TypeError(`${key}: expected a non-empty string`);
  }
  return value;
}
function count(value, key) {
  if (value === void 0 || value === null) {
    return void 0;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new TypeError(`${key}: expected a whole number from 1`);
  }
  return value;
}
function texts(value, key) {
  if (value === void 0 || value === null) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new TypeError(`${key}: expected a list of strings`);
  }
  return value;
}
function oneOf(value, key, allowed) {
  const found2 = allowed.find((item) => item === value);
  if (found2 === void 0) {
    throw new Error(`${key}: expected one of ${allowed.join(", ")}`);
  }
  return found2;
}

// adapters/env.ts
import { realpathSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join3 } from "node:path";

// ../telemetry/src/events.ts
import { existsSync } from "node:fs";

// ../telemetry/src/schema.ts
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
var FILTER_ATTRIBUTES = { project: "team.project", feature: "team.feature", runId: "team.run_id", ticket: "team.ticket" };
var EVENT_SEQ = "team.event.seq";
var attributeSql = (name) => `json_extract(attributes, '$."${name}"')`;
var MIGRATIONS = [
  `
  CREATE TABLE resources (id INTEGER PRIMARY KEY, attributes TEXT NOT NULL UNIQUE);
  CREATE TABLE spans (
    trace_id TEXT NOT NULL, span_id TEXT NOT NULL, parent_span_id TEXT, resource_id INTEGER NOT NULL REFERENCES resources,
    name TEXT NOT NULL, kind TEXT NOT NULL, start_ns INTEGER NOT NULL, end_ns INTEGER NOT NULL,
    status TEXT NOT NULL, status_message TEXT, attributes TEXT NOT NULL, links TEXT NOT NULL,
    PRIMARY KEY (trace_id, span_id)
  );
  CREATE TABLE span_events (
    trace_id TEXT NOT NULL, span_id TEXT NOT NULL, time_ns INTEGER NOT NULL, name TEXT NOT NULL, attributes TEXT NOT NULL,
    FOREIGN KEY (trace_id, span_id) REFERENCES spans
  );
  CREATE INDEX span_events_span ON span_events (trace_id, span_id);
  CREATE TABLE logs (
    time_ns INTEGER NOT NULL, severity TEXT NOT NULL, body TEXT NOT NULL, attributes TEXT NOT NULL,
    trace_id TEXT, span_id TEXT, resource_id INTEGER NOT NULL REFERENCES resources
  );
  CREATE TABLE metric_points (
    name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('counter', 'gauge', 'histogram')), time_ns INTEGER NOT NULL,
    value REAL NOT NULL, attributes TEXT NOT NULL, resource_id INTEGER NOT NULL REFERENCES resources
  );
  CREATE INDEX spans_time ON spans (start_ns);
  CREATE INDEX spans_trace ON spans (trace_id);
  CREATE INDEX spans_feature ON spans (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX spans_run ON spans (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX spans_ticket ON spans (json_extract(attributes, '$."team.ticket"'));
  CREATE INDEX logs_time ON logs (time_ns);
  CREATE INDEX logs_trace ON logs (trace_id);
  CREATE INDEX logs_feature ON logs (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX logs_run ON logs (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX logs_ticket ON logs (json_extract(attributes, '$."team.ticket"'));
  CREATE INDEX metric_points_time ON metric_points (time_ns);
  CREATE INDEX metric_points_feature ON metric_points (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX metric_points_run ON metric_points (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX metric_points_ticket ON metric_points (json_extract(attributes, '$."team.ticket"'));
  `,
  `
  CREATE UNIQUE INDEX logs_event ON logs (json_extract(attributes, '$."team.project"'), json_extract(attributes, '$."team.event.seq"'))
    WHERE json_extract(attributes, '$."team.event.seq"') IS NOT NULL;
  `
];
var BUSY_MS = 2e3;
var contended = (error) => [5, 6].includes(error.errcode % 256);
var userVersion = (db) => Number(db.prepare("PRAGMA user_version").get()?.["user_version"]);
function migrate(db, migrations = MIGRATIONS) {
  const known = (version2) => {
    if (version2 > migrations.length) {
      throw new Error(`telemetry database is version ${String(version2)}, newer than this release's ${String(migrations.length)}; update it`);
    }
    return version2;
  };
  if (known(userVersion(db)) === migrations.length) {
    return;
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const migration of migrations.slice(known(userVersion(db)))) {
      db.exec(migration);
    }
    db.exec(`PRAGMA user_version = ${String(migrations.length)}; COMMIT`);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
function useWal(db) {
  const giveUp = Date.now() + BUSY_MS;
  for (; ; ) {
    try {
      db.exec("PRAGMA journal_mode = WAL");
      return;
    } catch (error) {
      if (!contended(error) || Date.now() > giveUp) {
        throw error;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
}
function openDatabase(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA busy_timeout = ${String(BUSY_MS)}`);
    if (userVersion(db) <= MIGRATIONS.length) {
      useWal(db);
    }
    migrate(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

// ../telemetry/src/write.ts
var stable = (attributes) => JSON.stringify(Object.fromEntries(Object.entries(attributes).sort(([a], [b]) => a.localeCompare(b))));
function resourceId(db, resource) {
  const attributes = stable(resource);
  db.prepare("INSERT OR IGNORE INTO resources (attributes) VALUES (?)").run(attributes);
  return Number(db.prepare("SELECT id FROM resources WHERE attributes = ?").get(attributes)?.["id"]);
}
function insertSpans(db, resource, spans) {
  const insert = db.prepare(
    `INSERT INTO spans (trace_id, span_id, parent_span_id, resource_id, name, kind, start_ns, end_ns, status, status_message, attributes, links)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertEvent = db.prepare("INSERT INTO span_events (trace_id, span_id, time_ns, name, attributes) VALUES (?, ?, ?, ?, ?)");
  for (const span of spans) {
    insert.run(
      span.traceId,
      span.spanId,
      span.parentSpanId ?? null,
      resource,
      span.name,
      span.kind,
      span.startNs,
      span.endNs,
      span.status.code,
      span.status.message ?? null,
      JSON.stringify(span.attributes),
      JSON.stringify(span.links)
    );
    for (const event of span.events) {
      insertEvent.run(span.traceId, span.spanId, event.timeNs, event.name, JSON.stringify(event.attributes));
    }
  }
}
function insertLogs(db, resource, logs, insertVerb = "INSERT") {
  const log2 = db.prepare(`${insertVerb} INTO logs (time_ns, severity, body, attributes, trace_id, span_id, resource_id) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  for (const record of logs) {
    log2.run(record.timeNs, record.severity, record.body, JSON.stringify(record.attributes), record.traceId ?? null, record.spanId ?? null, resource);
  }
}
function insertAll(db, batch) {
  const resource = resourceId(db, batch.resource);
  insertSpans(db, resource, batch.spans ?? []);
  insertLogs(db, resource, batch.logs ?? []);
  const metric = db.prepare("INSERT INTO metric_points (name, kind, time_ns, value, attributes, resource_id) VALUES (?, ?, ?, ?, ?, ?)");
  for (const point of batch.metrics ?? []) {
    metric.run(point.name, point.kind, point.timeNs, point.value, JSON.stringify(point.attributes), resource);
  }
}
function transact(path, insert) {
  try {
    const db = openDatabase(path);
    try {
      db.exec("BEGIN IMMEDIATE");
      insert(db);
      db.exec("COMMIT");
    } finally {
      db.close();
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
var appendTelemetry = (path, batch) => transact(path, (db) => {
  insertAll(db, batch);
});
var appendEventLogs = (path, resource, logs) => transact(path, (db) => {
  insertLogs(db, resourceId(db, resource), logs, "INSERT OR IGNORE");
});

// ../telemetry/src/events.ts
var REVIEW_ROLES = "team.review_roles";
function exportedSeq(path, project) {
  if (!existsSync(path)) {
    return 0;
  }
  const db = openDatabase(path);
  try {
    const sql = `SELECT max(${attributeSql(EVENT_SEQ)}) AS seq FROM logs WHERE ${attributeSql(FILTER_ATTRIBUTES.project)} = ? AND ${attributeSql(EVENT_SEQ)} IS NOT NULL`;
    return Number(db.prepare(sql).get(project)?.["seq"] ?? 0);
  } finally {
    db.close();
  }
}
function exportEvents(path, resource, project, events, reviewRoles) {
  const records = events.map(({ seq, feature, runId, type, v, actor, data, at, traceId }) => ({
    ...traceId !== void 0 && { traceId },
    timeNs: BigInt(Date.parse(at)) * 1000000n,
    severity: "info",
    body: type,
    attributes: {
      "team.project": project,
      "team.feature": feature,
      "team.run_id": runId,
      [EVENT_SEQ]: seq,
      "team.event.type": type,
      "team.event.v": v,
      "team.event.actor": actor,
      "team.event.at": at,
      "team.event.data": JSON.stringify(data),
      ...reviewRoles && { [REVIEW_ROLES]: [...reviewRoles] }
    }
  }));
  return appendEventLogs(path, { ...resource, "team.project": project }, records);
}

// ../telemetry/src/location.ts
import { homedir } from "node:os";
import { join as join2 } from "node:path";
var telemetryDbPath = (env2) => join2(env2["AGENT_TELEMETRY_HOME"] || join2(env2["HOME"] || homedir(), ".agents", "telemetry"), "telemetry.db");

// adapters/env.ts
var env = process.env;
var featureFromEnv = () => env.TEAM_FEATURE;
var orcaBin = () => env.TEAM_ORCA_BIN ?? "orca";
var teamBin = () => env.TEAM_SELF ?? "team";
var skillsDir = () => env.AGENT_SKILLS_DIR ?? join3(homedir2(), ".agents", "skills");
var parserEnv = () => ({ STRICLI_NO_COLOR: env.STRICLI_NO_COLOR });
var telemetryDb = () => env.TEAM_TELEMETRY === "off" ? void 0 : telemetryDbPath(env);
var sessions = () => ({
  ...env.CLAUDE_CODE_SESSION_ID && { claude: env.CLAUDE_CODE_SESSION_ID },
  ...env.CODEX_THREAD_ID && { codex: env.CODEX_THREAD_ID }
});
function teamHome() {
  const path = env.AGENT_TEAM_HOME ?? join3(homedir2(), ".agents", "teams");
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

// adapters/files.ts
import { stat } from "node:fs/promises";
async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}
async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

// adapters/git-cli.ts
import { resolve } from "node:path";

// adapters/exec.ts
import { execFile } from "node:child_process";
import { promisify } from "node:util";
var run = promisify(execFile);
async function exec(bin, args, cwd, input) {
  const running = run(bin, args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (input !== void 0) {
    running.child.stdin?.on("error", () => {
    });
    running.child.stdin?.end(input);
  }
  const { stdout } = await running;
  return stdout.trim();
}

// adapters/git-cli.ts
async function originHas(cwd, branch) {
  try {
    await exec("git", ["ls-remote", "--exit-code", "origin", `refs/heads/${branch}`], cwd);
    return true;
  } catch (error) {
    if (error.code === 2) {
      return false;
    }
    throw error;
  }
}
async function fetched(cwd, branch) {
  const ref = `refs/remotes/origin/${branch}`;
  try {
    if (!await originHas(cwd, branch)) {
      return;
    }
    await exec("git", ["fetch", "--quiet", "origin", `+refs/heads/${branch}:${ref}`], cwd);
  } catch (error) {
    const why = error.message.trim().replaceAll(/\s+/g, " ");
    throw new Error(`cannot fetch ${branch} from origin: ${why}
  fix: rerun when origin answers, or start from what is here with --base origin/${branch}`, {
      cause: error
    });
  }
  return gitCli.commit(cwd, ref);
}
async function startOf(cwd, base) {
  const local = await gitCli.commit(cwd, `refs/heads/${base}`);
  const other = local ? void 0 : await gitCli.commit(cwd, base);
  if (other) {
    return other;
  }
  const remotes = await exec("git", ["remote"], cwd);
  const remote = remotes.split("\n").includes("origin") ? await fetched(cwd, base) : void 0;
  if (!remote) {
    return local ?? base;
  }
  if (!local || await gitCli.isAncestor(cwd, local, remote)) {
    return remote;
  }
  if (await gitCli.isAncestor(cwd, remote, local)) {
    return local;
  }
  throw new Error(`${base} and origin/${base} have diverged
  fix: name the start: --base origin/${base}, or --base ${local} for the local one`);
}
var gitCli = {
  commonDir: async (cwd) => resolve(cwd, await exec("git", ["rev-parse", "--git-common-dir"], cwd)),
  worktree: (cwd) => exec("git", ["rev-parse", "--show-toplevel"], cwd),
  branch: (cwd) => exec("git", ["branch", "--show-current"], cwd),
  async commit(cwd, ref) {
    try {
      return await exec("git", ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`], cwd);
    } catch {
      return;
    }
  },
  async ensureBranch(cwd, branch, base) {
    const found2 = await exec("git", ["branch", "--list", branch], cwd);
    if (!found2) {
      await exec("git", ["branch", "--no-track", branch, await startOf(cwd, base)], cwd);
    }
  },
  async findBranch(cwd, branch) {
    const ref = `refs/heads/${branch}`;
    const head = await gitCli.commit(cwd, ref);
    if (!head) {
      return;
    }
    const checkedOutAt = await exec("git", ["for-each-ref", "--format=%(worktreepath)", ref], cwd);
    return { head, ...checkedOutAt && { checkedOutAt } };
  },
  async isAncestor(cwd, ancestor, commit) {
    try {
      await exec("git", ["merge-base", "--is-ancestor", ancestor, commit], cwd);
      return true;
    } catch (error) {
      if (error.code === 1) {
        return false;
      }
      throw error;
    }
  },
  async mergeBase(cwd, one, other) {
    try {
      return await exec("git", ["merge-base", one, other], cwd);
    } catch (error) {
      if (error.code === 1) {
        return;
      }
      throw error;
    }
  },
  async mergeTree(cwd, ours, theirs) {
    try {
      return await exec("git", ["merge-tree", "--write-tree", "--no-messages", ours, theirs], cwd);
    } catch (error) {
      if (error.code === 1) {
        return;
      }
      throw error;
    }
  },
  commitTree: (cwd, tree, parents, message) => exec("git", ["commit-tree", tree, ...parents.flatMap((parent) => ["-p", parent]), "-m", message], cwd),
  async moveBranch(cwd, branch, from, to) {
    await exec("git", ["update-ref", "-m", "team integrate", `refs/heads/${branch}`, to, from], cwd);
  },
  async fastForward(worktree, commit) {
    await exec("git", ["merge", "--ff-only", "--quiet", commit], worktree);
  },
  async changes(worktree) {
    const status3 = await exec("git", ["status", "--porcelain", "--untracked-files=normal"], worktree);
    return status3 ? status3.split("\n").map((line) => line.trim()) : [];
  }
};

// adapters/integrations.ts
import { spawn } from "node:child_process";
var scriptHooks = (cwd) => ({
  run: (script, event) => new Promise((resolve4, reject) => {
    const child = spawn(script, { cwd, stdio: ["pipe", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve4();
      } else {
        reject(new Error(`hook ${script} exited ${String(code)}`));
      }
    });
    child.stdin.on("error", () => {
    });
    child.stdin.end(JSON.stringify(event));
  })
});

// adapters/orca-cli.ts
var statuses = /* @__PURE__ */ new Set(["pending", "ready", "dispatched", "completed", "failed", "blocked"]);
function toTask(row) {
  if (typeof row !== "object" || row === null) {
    return void 0;
  }
  const { id, status: status3, title } = row;
  return typeof id === "string" && typeof status3 === "string" && statuses.has(status3) ? { id, status: status3, title: typeof title === "string" ? title : "" } : void 0;
}
var isRow = (value) => typeof value === "object" && value !== null;
var rows = (value) => Array.isArray(value) ? value.filter((row) => isRow(row)) : [];
var texts2 = (value) => Array.isArray(value) ? value.filter((one) => typeof one === "string") : [];
function toWorker({ taskId, dispatchId, state, attention }) {
  return typeof taskId === "string" && typeof dispatchId === "string" && typeof state === "string" ? { taskId, dispatchId, state, attention: texts2(attention) } : void 0;
}
function toQuestion({ id, questionStatus, payload }) {
  return typeof id === "string" && questionStatus === "pending" && isRow(payload) && typeof payload.dispatchId === "string" ? { id, dispatchId: payload.dispatchId } : void 0;
}
function toApproval({ type, body, payload }) {
  if (typeof payload !== "string") {
    return void 0;
  }
  const { dispatchId, approval } = JSON.parse(payload);
  if (typeof dispatchId !== "string" || !isRow(approval) || typeof approval.approvalId !== "string") {
    return void 0;
  }
  const { approvalId: id, state, summary } = approval;
  const title = isRow(summary) && typeof summary.title === "string" ? summary.title : "";
  const approvable = typeof body === "string" && body.includes(`orchestration approve --dispatch ${dispatchId} --prompt ${id} `);
  return { id, dispatchId, title, approvable, open: state === "open", asks: type === "escalation" };
}
function openPrompts(messages) {
  const approvals = found(messages, toApproval);
  const closed = new Set(approvals.filter(({ open }) => !open).map(({ id }) => id));
  return approvals.filter(({ id, asks }) => asks && !closed.has(id)).map(({ id, dispatchId, title, approvable }) => ({ id, dispatchId, title, approvable }));
}
var found = (value, read) => rows(value).map((row) => read(row)).filter((one) => one !== void 0);
function text2(command, result, name) {
  const value = result[name];
  if (typeof value !== "string" || value === "") {
    throw new TypeError(`orca ${command}: no ${name} in the reply`);
  }
  return value;
}
function workspacePath(workspace) {
  const [, path] = /^.*?::(.+)$/.exec(workspace) ?? [];
  if (!path) {
    throw new Error(`orca worker-start: workspace "${workspace}" is not <repoId>::<path>`);
  }
  return path;
}
var orchestration = "orchestration";
var flag2 = (name, value) => value === void 0 ? [] : [name, value];
var atPath = (path) => ["--worktree", `path:${path}`];
var worktreeArgs = (worktree) => "path" in worktree ? atPath(worktree.path) : (
  // `--setup run`: the repo's orca.yaml setup runs without the PO's approval. Orca rejects it for an existing worktree.
  ["--worktree", "new-child", "--name", worktree.newChild, "--base-branch", worktree.base, "--setup", "run"]
);
var failure = (error) => {
  const { message, stdout } = error;
  return [message.trim(), stdout?.trim()].filter(Boolean).join("\n");
};
function orcaCli(bin) {
  async function request(command, args, input, group2 = orchestration) {
    const name = group2 === orchestration ? `orca ${command}` : `orca ${group2} ${command}`;
    let stdout;
    try {
      stdout = await exec(bin, [group2, command, ...args, "--json"], void 0, input);
    } catch (error) {
      throw new Error(`${name} failed: ${failure(error)}`, { cause: error });
    }
    const reply = JSON.parse(stdout);
    if (!reply.ok || !reply.result) {
      throw new Error(`${name}: ${reply.error?.code ?? "error"}: ${reply.error?.message ?? stdout}`);
    }
    return reply.result;
  }
  const call = (command, args, input) => request(command, [...args, "--environment", "local"], input);
  async function workerPages(runId, cursor) {
    const { workers, nextCursor } = await call("worker-list", ["--run", runId, "--limit", "100", ...flag2("--cursor", cursor)]);
    const page = found(workers, toWorker);
    return typeof nextCursor === "string" ? [...page, ...await workerPages(runId, nextCursor)] : page;
  }
  const mail = async (runId, args) => (await call("inbox", ["--terminal", `run:${runId}`, ...args])).messages;
  return {
    async createRun(objective) {
      return text2("run-create", await call("run-create", ["--objective", objective]), "runId");
    },
    async tasks(runId) {
      const { tasks } = await call("task-list", ["--run", runId]);
      return Array.isArray(tasks) ? tasks.map((row) => toTask(row)).filter((task) => task !== void 0) : [];
    },
    workers: (runId) => workerPages(runId),
    async questions(runId) {
      return found(await mail(runId, ["--pending-questions"]), toQuestion);
    },
    async prompts(runId) {
      return openPrompts(await mail(runId, ["--full", "--limit", "200"]));
    },
    async createTask(runId, title, spec) {
      return text2("task-create", await call("task-create", ["--run", runId, "--task-title", title, "--spec-file", "-"], spec), "taskId");
    },
    async startWorker(runId, taskId, { worktree, agent, model, effort }) {
      const command = "worker-start";
      const args = ["--run", runId, "--task", taskId, ...worktreeArgs(worktree), "--agent", agent, ...flag2("--model", model), ...flag2("--effort", effort)];
      const result = await call(command, args);
      return { dispatchId: text2(command, result, "dispatchId"), workspace: workspacePath(text2(command, result, "workspace")) };
    },
    async followUp(runId, dispatchId, subject, spec) {
      const command = "send";
      const result = await call(command, ["--to", `dispatch:${dispatchId}`, "--run", runId, "--subject", subject, "--body-file", "-"], spec);
      if (result.delivery !== "follow_up" && result.delivery !== "reopened") {
        throw new Error(`orca send: ${dispatchId} took it as mail (delivery ${String(result.delivery)}), not as a new Task`);
      }
      return { taskId: text2(command, result, "taskId"), dispatchId: text2(command, result, "dispatchId") };
    },
    async workerDone({ taskId, dispatchId, outcome, reportPath, subject, body }) {
      const ids = ["--task-id", taskId, "--dispatch-id", dispatchId, "--report-path", reportPath];
      await request("send", ["--type", "worker_done", "--outcome", outcome, ...ids, "--subject", subject, "--body-file", "-"], body);
    },
    async removeWorktree(path, discardUntracked) {
      const args = [...atPath(path), ...discardUntracked ? ["--force"] : [], "--environment", "local"];
      const { removed, removing } = await request("rm", args, void 0, "worktree");
      if (removed !== true) {
        const why = removing === true ? "Orca is still removing it, and that can fail" : "the reply does not confirm the removal";
        throw new Error(`orca worktree rm: ${path} is not removed yet: ${why}; nothing was recorded. Check orca worktree list, then rerun the same command`);
      }
    }
  };
}

// adapters/sqlite-store.ts
import { mkdirSync as mkdirSync2 } from "node:fs";
import { dirname as dirname2 } from "node:path";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";

// domain/upcast.ts
var upcasters = {};
function upcast(event) {
  let current = event;
  let step = upcasters[current.type]?.[current.v];
  while (step) {
    current = step(current);
    step = upcasters[current.type]?.[current.v];
  }
  return current;
}

// adapters/sqlite-store.ts
var schema = `
PRAGMA busy_timeout = 10000;
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS event (
  seq      INTEGER PRIMARY KEY AUTOINCREMENT,
  feature  TEXT NOT NULL,
  run_id   TEXT NOT NULL,
  type     TEXT NOT NULL,
  v        INTEGER NOT NULL,
  actor    TEXT NOT NULL,
  idem_key TEXT UNIQUE,
  data     TEXT NOT NULL,
  trace_id TEXT,
  at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS event_feature ON event (feature, seq);
CREATE TRIGGER IF NOT EXISTS event_no_update BEFORE UPDATE ON event BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
CREATE TRIGGER IF NOT EXISTS event_no_delete BEFORE DELETE ON event BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
`;
function openSqliteStore(path) {
  mkdirSync2(dirname2(path), { recursive: true });
  const db = new DatabaseSync2(path);
  db.exec(schema);
  const select = db.prepare("SELECT * FROM event WHERE feature = ? ORDER BY seq");
  const selectAfter = db.prepare("SELECT * FROM event WHERE seq > ? ORDER BY seq");
  const selectRuns = db.prepare("SELECT * FROM event WHERE type IN ('run.started', 'run.closed') ORDER BY seq");
  const insert = db.prepare(
    `INSERT INTO event (feature, run_id, type, v, actor, idem_key, data, trace_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (idem_key) DO NOTHING RETURNING *`
  );
  const closedRun = db.prepare("SELECT 1 FROM event WHERE feature = ? AND type = 'run.closed'");
  const byKey = db.prepare("SELECT * FROM event WHERE idem_key = ?");
  const add = (event) => {
    const row = insert.get(
      event.feature,
      event.runId,
      event.type,
      event.v,
      event.actor,
      event.idemKey ?? null,
      JSON.stringify(event.data),
      event.traceId ?? null,
      (/* @__PURE__ */ new Date()).toISOString()
    );
    const found2 = row ?? (event.idemKey === void 0 ? void 0 : byKey.get(event.idemKey));
    if (!found2) {
      throw new Error("event store: insert returned no row");
    }
    return { event: upcast(toEvent(found2)), existing: !row };
  };
  return {
    read: (feature) => select.all(feature).map((row) => upcast(toEvent(row))),
    readAfter: (seq) => selectAfter.all(seq).map((row) => upcast(toEvent(row))),
    runs() {
      const events = selectRuns.all().map((row) => upcast(toEvent(row)));
      const closed = new Set(events.filter(({ type }) => type === "run.closed").map(({ feature }) => feature));
      return events.filter(({ type }) => type === "run.started").map((event) => ({ feature: event.feature, runId: event.runId, branch: field(event, "branch"), closed: closed.has(event.feature) }));
    },
    append(events, openFeature) {
      db.exec("BEGIN IMMEDIATE");
      try {
        if (openFeature !== void 0 && closedRun.get(openFeature)) {
          db.exec("ROLLBACK");
          return { recorded: [], existing: [], closed: true };
        }
        const added = events.map((event) => add(event));
        db.exec("COMMIT");
        const rows2 = (existing) => added.filter((one) => one.existing === existing).map(({ event }) => event);
        return { recorded: rows2(false), existing: rows2(true) };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => {
      db.close();
    }
  };
}
function toEvent(row) {
  const traceId = row.trace_id;
  return {
    seq: Number(row.seq),
    feature: String(row.feature),
    runId: String(row.run_id),
    type: String(row.type),
    v: Number(row.v),
    actor: String(row.actor),
    data: JSON.parse(String(row.data)),
    at: String(row.at),
    ...typeof row.idem_key === "string" ? { idemKey: row.idem_key } : {},
    ...typeof traceId === "string" ? { traceId } : {}
  };
}

// adapters/telemetry-noop.ts
var noopTelemetry = {
  command: (_name, work) => work(),
  effect: (_name, work) => work(),
  set: () => {
  },
  log: () => {
  },
  count: () => {
  },
  link: () => {
  },
  traceId: () => "",
  export: () => {
  }
};

// adapters/telemetry-sqlite.ts
import { randomBytes } from "node:crypto";
var rootSpanId = (traceId) => traceId.slice(16);
var toNs = (ms) => BigInt(Math.round((performance.timeOrigin + ms) * 1e3)) * 1000n;
var nowNs = () => toNs(performance.now());
function merged(facts, more) {
  const lists = Object.entries(more).flatMap(([name, value]) => {
    const before = facts[name];
    return Array.isArray(value) && Array.isArray(before) ? [[name, [.../* @__PURE__ */ new Set([...before, ...value])]]] : [];
  });
  return { ...facts, ...more, ...Object.fromEntries(lists) };
}
var status = (error) => error === void 0 ? { code: "ok" } : { code: "error", message: error };
var messageOf = (error) => error instanceof Error ? error.message : String(error);
function sqliteTelemetry(path, resource) {
  let current;
  const span = (into, name, startNs, error, over) => {
    into.spans.push({
      traceId: into.traceId,
      spanId: randomBytes(8).toString("hex"),
      parentSpanId: rootSpanId(into.traceId),
      name,
      kind: "client",
      startNs,
      endNs: nowNs(),
      status: status(error),
      attributes: {},
      links: [],
      events: [],
      ...over
    });
  };
  function write(into) {
    const { facts, spans, logs, metrics } = into;
    const withFacts = (one) => ({ ...one, attributes: { ...facts, ...one.attributes } });
    const own = { ...resource, ..."team.project" in facts && { "team.project": facts["team.project"] } };
    appendTelemetry(path, { resource: own, spans: spans.map(withFacts), logs: logs.map(withFacts), metrics: metrics.map(withFacts) });
  }
  return {
    async command(name, work, since = performance.now()) {
      const into = { traceId: randomBytes(16).toString("hex"), facts: {}, spans: [], logs: [], metrics: [], links: [], pending: [] };
      current = into;
      const startNs = toNs(since);
      const end = (error) => {
        current = void 0;
        span(into, `team ${name}`, startNs, error, {
          spanId: rootSpanId(into.traceId),
          parentSpanId: void 0,
          kind: "internal",
          links: into.links
        });
        const value = Number((nowNs() - startNs) / 1000n) / 1e3;
        into.metrics.push({ name: "team.command.duration_ms", kind: "histogram", timeNs: nowNs(), value, attributes: { "team.command": name } });
        write(into);
      };
      try {
        const code = await work().finally(() => Promise.allSettled(into.pending));
        end(code === 0 ? void 0 : into.logs.findLast(({ severity }) => severity === "error")?.body ?? `exit ${String(code)}`);
        return code;
      } catch (error) {
        end(messageOf(error));
        throw error;
      }
    },
    effect(name, work) {
      const into = current;
      if (!into) {
        return work();
      }
      const startNs = nowNs();
      const end = (error) => {
        span(into, name, startNs, error, {});
      };
      const failed = (error) => {
        end(messageOf(error));
        throw error;
      };
      try {
        const result = work();
        if (result instanceof Promise) {
          const ended = result.then((value) => {
            end();
            return value;
          }, failed);
          into.pending.push(ended);
          return ended;
        }
        end();
        return result;
      } catch (error) {
        return failed(error);
      }
    },
    set(facts) {
      if (current) {
        current.facts = merged(current.facts, facts);
      }
    },
    log(severity, body, facts = {}) {
      current?.logs.push({
        timeNs: nowNs(),
        severity,
        body,
        attributes: { ...facts },
        traceId: current.traceId,
        spanId: rootSpanId(current.traceId)
      });
    },
    count(name, facts = {}) {
      current?.metrics.push({ name, kind: "counter", timeNs: nowNs(), value: 1, attributes: { ...facts } });
    },
    link(traceId) {
      current?.links.push({ traceId, spanId: rootSpanId(traceId) });
    },
    traceId: () => current?.traceId ?? "",
    export(project, after, reviewRoles) {
      try {
        const events = after(exportedSeq(path, project));
        if (events.length > 0) {
          exportEvents(path, resource, project, events, reviewRoles());
        }
      } catch {
      }
    }
  };
}

// ../../node_modules/.pnpm/@stricli+core@1.3.0/node_modules/@stricli/core/dist/index.js
var ExitCode = {
  /**
   * Error was thrown by or otherwise caused by an integration.
   */
  IntegrationError: -10,
  /**
   * Unable to find a command in the application with the given command line arguments.
   */
  UnknownCommand: -5,
  /**
   * Unable to parse the specified arguments.
   */
  InvalidArgument: -4,
  /**
   * An error was thrown while loading the context for a command run.
   */
  ContextLoadError: -3,
  /**
   * Failed to load command module.
   */
  CommandLoadError: -2,
  /**
   * An unexpected error was thrown by or not caught by this library.
   */
  InternalError: -1,
  /**
   * Command executed successfully.
   */
  Success: 0,
  /**
   * Command module unexpectedly threw an error.
   */
  CommandRunError: 1
};
function convertKebabCaseToCamelCase(str) {
  return str.replace(/-./g, (match) => match[1].toUpperCase());
}
function convertCamelCaseToKebabCase(name) {
  return Array.from(name).map((char, i) => {
    const upper = char.toUpperCase();
    const lower = char.toLowerCase();
    if (i === 0 || upper !== char || upper === lower) {
      return char;
    }
    return `-${lower}`;
  }).join("");
}
function newSparseMatrix(defaultValue) {
  const values = /* @__PURE__ */ new Map();
  return {
    get: (...args) => {
      return values.get(args.join(",")) ?? defaultValue;
    },
    set: (value, ...args) => {
      values.set(args.join(","), value);
    }
    // toString([iMin, iMax], [jMin, jMax]) {
    //   const rows: string[] = [];
    //   for (let i = iMin; i <= iMax; ++i) {
    //     const row: string[] = [];
    //     for (let j = jMin; j <= jMax; ++j) {
    //       row.push(this.get(i, j).toString());
    //     }
    //     rows.push(row.join(", "));
    //   }
    //   return rows.join("\n");
    // },
  };
}
function damerauLevenshtein(a, b, options2) {
  const { threshold, weights } = options2;
  if (a === b) {
    return 0;
  }
  const lengthDiff = Math.abs(a.length - b.length);
  if (typeof threshold === "number" && lengthDiff > threshold) {
    return Infinity;
  }
  const matrix = newSparseMatrix(Infinity);
  matrix.set(0, -1, -1);
  for (let j = 0; j < b.length; ++j) {
    matrix.set((j + 1) * weights.insertion, -1, j);
  }
  for (let i = 0; i < a.length; ++i) {
    matrix.set((i + 1) * weights.deletion, i, -1);
  }
  let prevRowMinDistance = -Infinity;
  for (let i = 0; i < a.length; ++i) {
    let rowMinDistance = Infinity;
    for (let j = 0; j <= b.length - 1; ++j) {
      const cost = a[i] === b[j] ? 0 : 1;
      const distances = [
        // deletion
        matrix.get(i - 1, j) + weights.deletion,
        // insertion
        matrix.get(i, j - 1) + weights.insertion,
        // substitution
        matrix.get(i - 1, j - 1) + cost * weights.substitution
      ];
      if (a[i] === b[j - 1] && a[i - 1] === b[j]) {
        distances.push(matrix.get(i - 2, j - 2) + cost * weights.transposition);
      }
      const minDistance = Math.min(...distances);
      matrix.set(minDistance, i, j);
      if (minDistance < rowMinDistance) {
        rowMinDistance = minDistance;
      }
    }
    if (rowMinDistance > threshold) {
      if (prevRowMinDistance > threshold) {
        return Infinity;
      }
      prevRowMinDistance = rowMinDistance;
    } else {
      prevRowMinDistance = -Infinity;
    }
  }
  const distance = matrix.get(a.length - 1, b.length - 1);
  if (distance > threshold) {
    return Infinity;
  }
  return distance;
}
function compareAlternatives(a, b, target) {
  const cmp = a[1] - b[1];
  if (cmp !== 0) {
    return cmp;
  }
  const aStartsWith = a[0].startsWith(target);
  const bStartsWith = b[0].startsWith(target);
  if (aStartsWith && !bStartsWith) {
    return -1;
  } else if (!aStartsWith && bStartsWith) {
    return 1;
  }
  return a[0].localeCompare(b[0]);
}
function filterClosestAlternatives(target, alternatives, options2) {
  const validAlternatives = alternatives.map((alt) => [alt, damerauLevenshtein(target, alt, options2)]).filter(([, dist]) => dist <= options2.threshold);
  const minDistance = Math.min(...validAlternatives.map(([, dist]) => dist));
  return validAlternatives.filter(([, dist]) => dist === minDistance).sort((a, b) => compareAlternatives(a, b, target)).map(([alt]) => alt);
}
var InternalError = class extends Error {
};
function formatException(exc) {
  if (exc instanceof Error) {
    return exc.stack ?? String(exc);
  }
  return String(exc);
}
function maximum(arr1, arr2) {
  const maxValues = [];
  const maxLength = Math.max(arr1.length, arr2.length);
  for (let i = 0; i < maxLength; ++i) {
    maxValues[i] = Math.max(arr1[i], arr2[i]);
  }
  return maxValues;
}
function formatRowsWithColumns(cells, separators) {
  if (cells.length === 0) {
    return [];
  }
  const startingLengths = Array(Math.max(...cells.map((cellRow) => cellRow.length))).fill(0, 0);
  const maxLengths = cells.reduce((acc, cellRow) => {
    const lengths = cellRow.map((cell) => cell.length);
    return maximum(acc, lengths);
  }, startingLengths);
  return cells.map((cellRow) => {
    const firstCell = (cellRow[0] ?? "").padEnd(maxLengths[0]);
    return cellRow.slice(1).reduce(
      (parts, str, i, arr) => {
        const paddedStr = arr.length === i + 1 ? str : str.padEnd(maxLengths[i + 1]);
        return [...parts, separators?.[i] ?? " ", paddedStr];
      },
      [firstCell]
    ).join("").trimEnd();
  });
}
function joinWithGrammar(parts, grammar) {
  if (parts.length <= 1) {
    return parts[0] ?? "";
  }
  if (parts.length === 2) {
    return parts.join(` ${grammar.conjunction} `);
  }
  let allButLast = parts.slice(0, parts.length - 1).join(", ");
  if (grammar.serialComma) {
    allButLast += ",";
  }
  return [allButLast, grammar.conjunction, parts[parts.length - 1]].join(" ");
}
function group(array, callback) {
  return array.reduce((groupings, item) => {
    const key = callback(item);
    const groupItems = groupings[key] ?? [];
    groupItems.push(item);
    groupings[key] = groupItems;
    return groupings;
  }, {});
}
function groupBy(array, selector) {
  return group(array, (item) => item[selector]);
}
async function allSettledOrElse(values) {
  const results = await Promise.allSettled(values);
  const grouped = groupBy(results, "status");
  if (grouped.rejected && grouped.rejected.length > 0) {
    return { status: "rejected", reasons: grouped.rejected.map((result) => result.reason) };
  }
  return { status: "fulfilled", value: grouped.fulfilled?.map((result) => result.value) ?? [] };
}
var TRUTHY_VALUES = /* @__PURE__ */ new Set(["true", "t", "yes", "y", "on", "1", ""]);
var FALSY_VALUES = /* @__PURE__ */ new Set(["false", "f", "no", "n", "off", "0"]);
var looseBooleanParser = (input) => {
  const value = input.toLowerCase();
  if (TRUTHY_VALUES.has(value)) {
    return true;
  }
  if (FALSY_VALUES.has(value)) {
    return false;
  }
  throw new SyntaxError(`Cannot convert ${input} to a boolean`);
};
var numberParser = (input) => {
  const value = Number(input);
  if (Number.isNaN(value)) {
    throw new SyntaxError(`Cannot convert ${input} to a number`);
  }
  return value;
};
var ArgumentScannerError = class extends InternalError {
  _brand;
};
function formatMessageForArgumentScannerError(error, formatter) {
  const errorType = error.constructor.name;
  const formatError = formatter[errorType];
  if (formatError) {
    return formatError(error);
  }
  return error.message;
}
function resolveAllowedNegationForFlags(flags) {
  return Object.fromEntries(
    Object.entries(flags).map(([internalFlagName, flag3]) => {
      return [internalFlagName, flag3.kind === "boolean" && flag3.withNegated !== false];
    })
  );
}
function resolveAliases(flags, aliases, scannerCaseStyle) {
  return Object.fromEntries(
    Object.entries(aliases).map(([alias, internalFlagName_]) => {
      const internalFlagName = internalFlagName_;
      const flag3 = flags[internalFlagName];
      if (!flag3) {
        const externalFlagName = asExternal(internalFlagName, scannerCaseStyle);
        throw new FlagNotFoundError(externalFlagName, [], alias);
      }
      return [alias, [internalFlagName, flag3]];
    })
  );
}
var FlagNotFoundError = class extends ArgumentScannerError {
  /**
   * Command line input that triggered this error.
   */
  input;
  /**
   * Set of proposed suggestions that are similar to the input.
   */
  corrections;
  /**
   * Set if error was caused indirectly by an alias.
   * This indicates that something is wrong with the command configuration itself.
   */
  aliasName;
  constructor(input, corrections, aliasName) {
    let message = `No flag registered for --${input}`;
    if (aliasName) {
      message += ` (aliased from -${aliasName})`;
    } else if (corrections.length > 0) {
      const formattedCorrections = joinWithGrammar(
        corrections.map((correction) => `--${correction}`),
        {
          kind: "conjunctive",
          conjunction: "or",
          serialComma: true
        }
      );
      message += `, did you mean ${formattedCorrections}?`;
    }
    super(message);
    this.input = input;
    this.corrections = corrections;
    this.aliasName = aliasName;
  }
};
var AliasNotFoundError = class extends ArgumentScannerError {
  /**
   * Command line input that triggered this error.
   */
  input;
  constructor(input) {
    super(`No alias registered for -${input}`);
    this.input = input;
  }
};
function getPlaceholder(param, index) {
  if (param.placeholder) {
    return param.placeholder;
  }
  return typeof index === "number" ? `arg${index}` : "args";
}
function asExternal(internal, scannerCaseStyle) {
  return scannerCaseStyle === "allow-kebab-for-camel" ? convertCamelCaseToKebabCase(internal) : internal;
}
var ArgumentParseError = class extends ArgumentScannerError {
  /**
   * External name of flag or placeholder for positional argument that was parsing this input.
   */
  externalFlagNameOrPlaceholder;
  /**
   * Command line input that triggered this error.
   */
  input;
  /**
   * Raw exception thrown from parse function.
   */
  exception;
  constructor(externalFlagNameOrPlaceholder, input, exception) {
    super(
      `Failed to parse "${input}" for ${externalFlagNameOrPlaceholder}: ${exception instanceof Error ? exception.message : String(exception)}`
    );
    this.externalFlagNameOrPlaceholder = externalFlagNameOrPlaceholder;
    this.input = input;
    this.exception = exception;
  }
};
function parseInput(externalFlagNameOrPlaceholder, parameter, input, context) {
  try {
    return parameter.parse.call(context, input);
  } catch (exc) {
    throw new ArgumentParseError(externalFlagNameOrPlaceholder, input, exc);
  }
}
var EnumValidationError = class extends ArgumentScannerError {
  /**
   * External name of flag that was parsing this input.
   */
  externalFlagName;
  /**
   * Command line input that triggered this error.
   */
  input;
  /**
   * All possible enum values.
   */
  values;
  constructor(externalFlagName, input, values, corrections) {
    let message = `Expected "${input}" to be one of (${values.join("|")})`;
    if (corrections.length > 0) {
      const formattedCorrections = joinWithGrammar(
        corrections.map((str) => `"${str}"`),
        {
          kind: "conjunctive",
          conjunction: "or",
          serialComma: true
        }
      );
      message += `, did you mean ${formattedCorrections}?`;
    }
    super(message);
    this.externalFlagName = externalFlagName;
    this.input = input;
    this.values = values;
  }
};
var UnsatisfiedFlagError = class extends ArgumentScannerError {
  /**
   * External name of flag that was active when this error was thrown.
   */
  externalFlagName;
  /**
   * External name of flag that interrupted the original flag.
   */
  nextFlagName;
  constructor(externalFlagName, nextFlagName) {
    let message = `Expected input for flag --${externalFlagName}`;
    if (nextFlagName) {
      message += ` but encountered --${nextFlagName} instead`;
    }
    super(message);
    this.externalFlagName = externalFlagName;
    this.nextFlagName = nextFlagName;
  }
};
var UnexpectedPositionalError = class extends ArgumentScannerError {
  /**
   * Expected (maximum) count of positional arguments.
   */
  expectedCount;
  /**
   * Command line input that triggered this error.
   */
  input;
  constructor(expectedCount, input) {
    super(`Too many arguments, expected ${expectedCount} but encountered "${input}"`);
    this.expectedCount = expectedCount;
    this.input = input;
  }
};
var UnsatisfiedPositionalError = class extends ArgumentScannerError {
  /**
   * Placeholder for positional argument that was active when this error was thrown.
   */
  placeholder;
  /**
   * If specified, indicates the minimum number of arguments that are expected and the last argument count.
   */
  limit;
  constructor(placeholder, limit) {
    let message;
    if (limit) {
      message = `Expected at least ${limit[0]} argument(s) for ${placeholder}`;
      if (limit[1] === 0) {
        message += " but found none";
      } else {
        message += ` but only found ${limit[1]}`;
      }
    } else {
      message = `Expected argument for ${placeholder}`;
    }
    super(message);
    this.placeholder = placeholder;
    this.limit = limit;
  }
};
function undoNegation(flagName) {
  if (flagName.startsWith("no") && flagName.length > 2) {
    if (flagName[2] === "-") {
      return flagName.slice(4);
    }
    const firstChar = flagName[2];
    const firstUpper = firstChar.toUpperCase();
    if (firstChar !== firstUpper) {
      return;
    }
    const firstLower = firstChar.toLowerCase();
    return firstLower + flagName.slice(3);
  }
}
function findInternalFlagMatch(externalFlagName, flags, allowsNegation, config) {
  const internalFlagName = externalFlagName;
  let flag3 = flags[internalFlagName];
  let foundFlagWithNegatedFalse;
  let foundFlagWithNegatedFalseFromKebabConversion = false;
  if (!flag3) {
    const internalWithoutNegation = undoNegation(internalFlagName);
    if (internalWithoutNegation) {
      flag3 = flags[internalWithoutNegation];
      if (flag3) {
        if (allowsNegation[internalWithoutNegation]) {
          return [internalWithoutNegation, flag3, true];
        } else {
          foundFlagWithNegatedFalse = internalWithoutNegation;
          flag3 = void 0;
        }
      }
    }
  }
  const camelCaseFlagName = convertKebabCaseToCamelCase(externalFlagName);
  if (config.caseStyle === "allow-kebab-for-camel" && !flag3) {
    flag3 = flags[camelCaseFlagName];
    if (flag3) {
      return [camelCaseFlagName, flag3];
    }
    const camelCaseWithoutNegation = undoNegation(camelCaseFlagName);
    if (camelCaseWithoutNegation) {
      flag3 = flags[camelCaseWithoutNegation];
      if (flag3) {
        if (allowsNegation[camelCaseWithoutNegation]) {
          return [camelCaseWithoutNegation, flag3, true];
        } else {
          foundFlagWithNegatedFalse = camelCaseWithoutNegation;
          foundFlagWithNegatedFalseFromKebabConversion = true;
          flag3 = void 0;
        }
      }
    }
  }
  if (!flag3) {
    if (foundFlagWithNegatedFalse) {
      let correction = foundFlagWithNegatedFalse;
      if (foundFlagWithNegatedFalseFromKebabConversion && externalFlagName.includes("-")) {
        correction = convertCamelCaseToKebabCase(foundFlagWithNegatedFalse);
      }
      throw new FlagNotFoundError(externalFlagName, [correction]);
    }
    if (camelCaseFlagName in flags) {
      throw new FlagNotFoundError(externalFlagName, [camelCaseFlagName]);
    }
    const kebabCaseFlagName = convertCamelCaseToKebabCase(externalFlagName);
    if (kebabCaseFlagName in flags) {
      throw new FlagNotFoundError(externalFlagName, [kebabCaseFlagName]);
    }
    const corrections = filterClosestAlternatives(internalFlagName, Object.keys(flags), config.distanceOptions);
    throw new FlagNotFoundError(externalFlagName, corrections);
  }
  return [internalFlagName, flag3];
}
function isNiladic(namedFlagWithNegation) {
  if (namedFlagWithNegation[1].kind === "boolean" || namedFlagWithNegation[1].kind === "counter") {
    return true;
  }
  return false;
}
var FLAG_SHORTHAND_PATTERN = /^-([a-z]+)$/i;
var FLAG_NAME_PATTERN = /^--([a-z][a-z-.\d_]+)$/i;
function findFlagsByArgument(arg, flags, allowsNegation, resolvedAliases, config) {
  const shorthandMatch = FLAG_SHORTHAND_PATTERN.exec(arg);
  if (shorthandMatch) {
    const batch = shorthandMatch[1];
    return Array.from(batch).map((alias) => {
      const aliasName = alias;
      const namedFlag = resolvedAliases[aliasName];
      if (!namedFlag) {
        throw new AliasNotFoundError(aliasName);
      }
      return namedFlag;
    });
  }
  const flagNameMatch = FLAG_NAME_PATTERN.exec(arg);
  if (flagNameMatch) {
    const externalFlagName = flagNameMatch[1];
    return [findInternalFlagMatch(externalFlagName, flags, allowsNegation, config)];
  }
  return [];
}
var FLAG_NAME_VALUE_PATTERN = /^--([a-z][a-z-.\d_]+)=(.+)$/i;
var ALIAS_VALUE_PATTERN = /^-([a-z])=(.+)$/i;
var InvalidNegatedFlagSyntaxError = class extends ArgumentScannerError {
  /**
   * External name of flag that was active when this error was thrown.
   */
  externalFlagName;
  /**
   * Input text equivalent to right hand side of input
   */
  valueText;
  constructor(externalFlagName, valueText) {
    super(`Cannot negate flag --${externalFlagName} and pass "${valueText}" as value`);
    this.externalFlagName = externalFlagName;
    this.valueText = valueText;
  }
};
function findFlagByArgumentWithInput(arg, flags, allowsNegation, resolvedAliases, config) {
  const flagsNameMatch = FLAG_NAME_VALUE_PATTERN.exec(arg);
  if (flagsNameMatch) {
    const externalFlagName = flagsNameMatch[1];
    const namedFlag = findInternalFlagMatch(externalFlagName, flags, allowsNegation, config);
    const valueText = flagsNameMatch[2];
    if (namedFlag[2]) {
      throw new InvalidNegatedFlagSyntaxError(externalFlagName, valueText);
    }
    return [namedFlag, valueText];
  }
  const aliasValueMatch = ALIAS_VALUE_PATTERN.exec(arg);
  if (aliasValueMatch) {
    const aliasName = aliasValueMatch[1];
    const namedFlag = resolvedAliases[aliasName];
    if (!namedFlag) {
      throw new AliasNotFoundError(aliasName);
    }
    const valueText = aliasValueMatch[2];
    return [namedFlag, valueText];
  }
}
async function parseInputsForFlag(externalFlagName, flag3, inputs, config, context) {
  if (!inputs) {
    if ("default" in flag3 && typeof flag3.default !== "undefined") {
      if (flag3.kind === "boolean") {
        return flag3.default;
      }
      if (flag3.kind === "enum") {
        if ("variadic" in flag3 && flag3.variadic && Array.isArray(flag3.default)) {
          const defaultArray = flag3.default;
          for (const value of defaultArray) {
            if (!flag3.values.includes(value)) {
              const corrections = filterClosestAlternatives(value, flag3.values, config.distanceOptions);
              throw new EnumValidationError(externalFlagName, value, flag3.values, corrections);
            }
          }
          return flag3.default;
        }
        return flag3.default;
      }
      if ("variadic" in flag3 && flag3.variadic && Array.isArray(flag3.default)) {
        const defaultArray = flag3.default;
        return Promise.all(defaultArray.map((input2) => parseInput(externalFlagName, flag3, input2, context)));
      }
      return parseInput(externalFlagName, flag3, flag3.default, context);
    }
    if (flag3.optional) {
      return;
    }
    if (flag3.kind === "boolean") {
      return false;
    } else if (flag3.kind === "counter") {
      return 0;
    }
    throw new UnsatisfiedFlagError(externalFlagName);
  }
  if (flag3.kind === "counter") {
    return inputs.reduce((total, input2) => {
      try {
        return total + numberParser.call(context, input2);
      } catch (exc) {
        throw new ArgumentParseError(externalFlagName, input2, exc);
      }
    }, 0);
  }
  if ("variadic" in flag3 && flag3.variadic) {
    if (flag3.kind === "enum") {
      for (const input2 of inputs) {
        if (!flag3.values.includes(input2)) {
          const corrections = filterClosestAlternatives(input2, flag3.values, config.distanceOptions);
          throw new EnumValidationError(externalFlagName, input2, flag3.values, corrections);
        }
      }
      return inputs;
    }
    return Promise.all(inputs.map((input2) => parseInput(externalFlagName, flag3, input2, context)));
  }
  const input = inputs[0];
  if (flag3.kind === "boolean") {
    try {
      return looseBooleanParser.call(context, input);
    } catch (exc) {
      throw new ArgumentParseError(externalFlagName, input, exc);
    }
  }
  if (flag3.kind === "enum") {
    if (!flag3.values.includes(input)) {
      const corrections = filterClosestAlternatives(input, flag3.values, config.distanceOptions);
      throw new EnumValidationError(externalFlagName, input, flag3.values, corrections);
    }
    return input;
  }
  return parseInput(externalFlagName, flag3, input, context);
}
var UnexpectedFlagError = class extends ArgumentScannerError {
  /**
   * External name of flag that was parsing this input.
   */
  externalFlagName;
  /**
   * Command line input that was previously encountered by this flag.
   */
  previousInput;
  /**
   * Command line input that triggered this error.
   */
  input;
  constructor(externalFlagName, previousInput, input) {
    super(`Too many arguments for --${externalFlagName}, encountered "${input}" after "${previousInput}"`);
    this.externalFlagName = externalFlagName;
    this.previousInput = previousInput;
    this.input = input;
  }
};
function isVariadicFlag(flag3) {
  if (flag3.kind === "counter") {
    return true;
  }
  if ("variadic" in flag3) {
    return Boolean(flag3.variadic);
  }
  return false;
}
function storeInput(flagInputs, scannerCaseStyle, [internalFlagName, flag3], input) {
  const inputs = flagInputs.get(internalFlagName) ?? [];
  if (inputs.length > 0 && !isVariadicFlag(flag3)) {
    const externalFlagName = asExternal(internalFlagName, scannerCaseStyle);
    throw new UnexpectedFlagError(externalFlagName, inputs[0], input);
  }
  if ("variadic" in flag3 && typeof flag3.variadic === "string") {
    const multipleInputs = input.split(flag3.variadic);
    flagInputs.set(internalFlagName, [...inputs, ...multipleInputs]);
  } else {
    flagInputs.set(internalFlagName, [...inputs, input]);
  }
}
function isFlagSatisfiedByInputs(flags, flagInputs, key) {
  const inputs = flagInputs.get(key);
  if (inputs) {
    const flag3 = flags[key];
    if (isVariadicFlag(flag3)) {
      return false;
    }
    return true;
  }
  return false;
}
function buildArgumentScanner(parameters, config) {
  const { flags = {}, aliases = {}, positional = { kind: "tuple", parameters: [] } } = parameters;
  const allowsNegation = resolveAllowedNegationForFlags(flags);
  const resolvedAliases = resolveAliases(flags, aliases, config.caseStyle);
  const positionalInputs = [];
  const flagInputs = /* @__PURE__ */ new Map();
  let positionalIndex = 0;
  let activeFlag;
  let treatInputsAsArguments = false;
  return {
    next: (input) => {
      if (!treatInputsAsArguments && config.allowArgumentEscapeSequence && input === "--") {
        if (activeFlag) {
          if (activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
            storeInput(flagInputs, config.caseStyle, activeFlag, "");
            activeFlag = void 0;
          } else {
            const externalFlagName = asExternal(activeFlag[0], config.caseStyle);
            throw new UnsatisfiedFlagError(externalFlagName);
          }
        }
        treatInputsAsArguments = true;
        return;
      }
      if (!treatInputsAsArguments) {
        const flagInput = findFlagByArgumentWithInput(input, flags, allowsNegation, resolvedAliases, config);
        if (flagInput) {
          if (activeFlag) {
            if (activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
              storeInput(flagInputs, config.caseStyle, activeFlag, "");
              activeFlag = void 0;
            } else {
              const externalFlagName = asExternal(activeFlag[0], config.caseStyle);
              const nextExternalFlagName = asExternal(flagInput[0][0], config.caseStyle);
              throw new UnsatisfiedFlagError(externalFlagName, nextExternalFlagName);
            }
          }
          storeInput(flagInputs, config.caseStyle, ...flagInput);
          return;
        }
        const nextFlags = findFlagsByArgument(input, flags, allowsNegation, resolvedAliases, config);
        if (nextFlags.length > 0) {
          if (activeFlag) {
            if (activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
              storeInput(flagInputs, config.caseStyle, activeFlag, "");
              activeFlag = void 0;
            } else {
              const externalFlagName = asExternal(activeFlag[0], config.caseStyle);
              const nextFlagName = asExternal(nextFlags[0][0], config.caseStyle);
              throw new UnsatisfiedFlagError(externalFlagName, nextFlagName);
            }
          }
          if (nextFlags.every(isNiladic)) {
            for (const nextFlag of nextFlags) {
              if (nextFlag[1].kind === "boolean") {
                storeInput(flagInputs, config.caseStyle, nextFlag, nextFlag[2] ? "false" : "true");
              } else {
                storeInput(flagInputs, config.caseStyle, nextFlag, "1");
              }
            }
          } else if (nextFlags.length > 1) {
            const nextFlagExpectingArg = nextFlags.find((nextFlag) => !isNiladic(nextFlag));
            const externalFlagName = asExternal(nextFlagExpectingArg[0], config.caseStyle);
            throw new UnsatisfiedFlagError(externalFlagName);
          } else {
            activeFlag = nextFlags[0];
          }
          return;
        }
      }
      if (activeFlag) {
        storeInput(flagInputs, config.caseStyle, activeFlag, input);
        activeFlag = void 0;
      } else {
        if (positional.kind === "tuple") {
          if (positionalIndex >= positional.parameters.length) {
            throw new UnexpectedPositionalError(positional.parameters.length, input);
          }
        } else {
          if (typeof positional.maximum === "number" && positionalIndex >= positional.maximum) {
            throw new UnexpectedPositionalError(positional.maximum, input);
          }
        }
        positionalInputs[positionalIndex] = input;
        ++positionalIndex;
      }
    },
    parseArguments: async (context) => {
      const errors = [];
      let positionalValues_p;
      if (positional.kind === "array") {
        if (typeof positional.minimum === "number" && positionalIndex < positional.minimum) {
          errors.push(
            new UnsatisfiedPositionalError(getPlaceholder(positional.parameter), [
              positional.minimum,
              positionalIndex
            ])
          );
        }
        positionalValues_p = allSettledOrElse(
          positionalInputs.map(async (input, i) => {
            const placeholder = getPlaceholder(positional.parameter, i + 1);
            return parseInput(placeholder, positional.parameter, input, context);
          })
        );
      } else {
        positionalValues_p = allSettledOrElse(
          positional.parameters.map(async (param, i) => {
            const placeholder = getPlaceholder(param, i + 1);
            const input = positionalInputs[i];
            if (typeof input !== "string") {
              if (typeof param.default === "string") {
                return parseInput(placeholder, param, param.default, context);
              }
              if (param.optional) {
                return;
              }
              throw new UnsatisfiedPositionalError(placeholder);
            }
            return parseInput(placeholder, param, input, context);
          })
        );
      }
      if (activeFlag && activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
        storeInput(flagInputs, config.caseStyle, activeFlag, "");
        activeFlag = void 0;
      }
      const flagEntries_p = allSettledOrElse(
        Object.entries(flags).map(async (entry) => {
          const [internalFlagName, flag3] = entry;
          const externalFlagName = asExternal(internalFlagName, config.caseStyle);
          if (activeFlag && activeFlag[0] === internalFlagName) {
            throw new UnsatisfiedFlagError(externalFlagName);
          }
          const inputs = flagInputs.get(internalFlagName);
          const value = await parseInputsForFlag(externalFlagName, flag3, inputs, config, context);
          return [internalFlagName, value];
        })
      );
      const [positionalValuesResult, flagEntriesResult] = await Promise.all([positionalValues_p, flagEntries_p]);
      if (positionalValuesResult.status === "rejected") {
        for (const reason of positionalValuesResult.reasons) {
          errors.push(reason);
        }
      }
      if (flagEntriesResult.status === "rejected") {
        for (const reason of flagEntriesResult.reasons) {
          errors.push(reason);
        }
      }
      if (errors.length > 0) {
        return { success: false, errors };
      }
      if (positionalValuesResult.status === "rejected") {
        throw new InternalError("Unknown failure while scanning positional arguments");
      }
      if (flagEntriesResult.status === "rejected") {
        throw new InternalError("Unknown failure while scanning flag arguments");
      }
      const parsedFlags = Object.fromEntries(flagEntriesResult.value);
      return { success: true, arguments: [parsedFlags, ...positionalValuesResult.value] };
    },
    proposeCompletions: async ({ partial, completionConfig, text: text4, context }) => {
      if (activeFlag) {
        return proposeFlagCompletionsForPartialInput(activeFlag[1], context, partial);
      }
      const completions = [];
      if (!treatInputsAsArguments) {
        const shorthandMatch = FLAG_SHORTHAND_PATTERN.exec(partial);
        if (completionConfig.includeAliases) {
          if (partial === "" || partial === "-") {
            const incompleteAliases = Object.entries(aliases).filter(
              (entry) => !isFlagSatisfiedByInputs(flags, flagInputs, entry[1])
            );
            for (const [alias] of incompleteAliases) {
              const flag3 = resolvedAliases[alias];
              if (flag3) {
                completions.push({
                  kind: "argument:flag",
                  completion: `-${alias}`,
                  brief: flag3[1].brief
                });
              }
            }
          } else if (shorthandMatch) {
            const partialAliases = Array.from(shorthandMatch[1]);
            const flagInputsIncludingPartial = new Map(flagInputs);
            for (const alias of partialAliases) {
              const namedFlag = resolvedAliases[alias];
              if (!namedFlag) {
                throw new AliasNotFoundError(alias);
              }
              storeInput(
                flagInputsIncludingPartial,
                config.caseStyle,
                namedFlag,
                namedFlag[1].kind === "boolean" ? "true" : "1"
              );
            }
            const lastAlias = partialAliases[partialAliases.length - 1];
            if (lastAlias) {
              const namedFlag = resolvedAliases[lastAlias];
              if (namedFlag) {
                completions.push({
                  kind: "argument:flag",
                  completion: partial,
                  brief: namedFlag[1].brief
                });
              }
            }
            const incompleteAliases = Object.entries(aliases).filter(
              (entry) => !isFlagSatisfiedByInputs(
                flags,
                flagInputsIncludingPartial,
                entry[1]
              )
            );
            for (const [alias] of incompleteAliases) {
              const flag3 = resolvedAliases[alias];
              if (flag3) {
                completions.push({
                  kind: "argument:flag",
                  completion: `${partial}${alias}`,
                  brief: flag3[1].brief
                });
              }
            }
          }
        }
        if (partial === "" || partial === "-" || partial.startsWith("--")) {
          if (config.allowArgumentEscapeSequence) {
            completions.push({
              kind: "argument:flag",
              completion: "--",
              brief: text4.briefs.argumentEscapeSequence
            });
          }
          let incompleteFlags = Object.entries(flags).filter(
            ([flagName]) => !isFlagSatisfiedByInputs(flags, flagInputs, flagName)
          );
          if (config.caseStyle === "allow-kebab-for-camel") {
            incompleteFlags = incompleteFlags.map(([flagName, param]) => {
              return [convertCamelCaseToKebabCase(flagName), param];
            });
          }
          const possibleFlags = incompleteFlags.map(([flagName, param]) => [`--${flagName}`, param]).filter(([flagName]) => flagName.startsWith(partial));
          completions.push(
            ...possibleFlags.map(([name, param]) => {
              return {
                kind: "argument:flag",
                completion: name,
                brief: param.brief
              };
            })
          );
        }
      }
      if (positional.kind === "array") {
        if (positional.parameter.proposeCompletions) {
          if (typeof positional.maximum !== "number" || positionalIndex < positional.maximum) {
            const positionalCompletions = await positional.parameter.proposeCompletions.call(
              context,
              partial
            );
            completions.push(
              ...positionalCompletions.map((value) => {
                return {
                  kind: "argument:value",
                  completion: value,
                  brief: positional.parameter.brief
                };
              })
            );
          }
        }
      } else {
        const nextPositional = positional.parameters[positionalIndex];
        if (nextPositional?.proposeCompletions) {
          const positionalCompletions = await nextPositional.proposeCompletions.call(context, partial);
          completions.push(
            ...positionalCompletions.map((value) => {
              return {
                kind: "argument:value",
                completion: value,
                brief: nextPositional.brief
              };
            })
          );
        }
      }
      return completions.filter(({ completion }) => completion.startsWith(partial));
    }
  };
}
async function proposeFlagCompletionsForPartialInput(flag3, context, partial) {
  if (typeof flag3.variadic === "string") {
    if (partial.endsWith(flag3.variadic)) {
      return proposeFlagCompletionsForPartialInput(flag3, context, "");
    }
  }
  let values;
  if (flag3.kind === "enum") {
    values = flag3.values;
  } else if (flag3.proposeCompletions) {
    values = await flag3.proposeCompletions.call(context, partial);
  } else {
    values = [];
  }
  return values.map((value) => {
    return {
      kind: "argument:value",
      completion: value,
      brief: flag3.brief
    };
  }).filter(({ completion }) => completion.startsWith(partial));
}
function listAllRouteNamesAndAliasesForScan(routeMap, scannerCaseStyle, config) {
  const displayCaseStyle = scannerCaseStyle === "allow-kebab-for-camel" ? "convert-camel-to-kebab" : scannerCaseStyle;
  let entries2 = routeMap.getAllEntries();
  if (!config.includeHiddenRoutes) {
    entries2 = entries2.filter((entry) => !entry.hidden);
  }
  return entries2.flatMap((entry) => {
    const routeName = entry.name[displayCaseStyle];
    if (config.includeAliases) {
      return [routeName, ...entry.aliases];
    }
    return [routeName];
  });
}
async function runCommand({ loader, parameters }, {
  context,
  inputs,
  scannerConfig,
  errorFormatting,
  determineExitCode,
  ansiColorByStream
}) {
  let parsedArguments;
  try {
    const scanner = buildArgumentScanner(parameters, scannerConfig);
    for (const input of inputs) {
      scanner.next(input);
    }
    const result = await scanner.parseArguments(context);
    if (result.success) {
      parsedArguments = result.arguments;
    } else {
      for (const error of result.errors) {
        const errorMessage = errorFormatting.exceptionWhileParsingArguments(error, ansiColorByStream.stderr);
        context.process.stderr.write(
          ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
        );
      }
      return ExitCode.InvalidArgument;
    }
  } catch (exc) {
    const errorMessage = errorFormatting.exceptionWhileParsingArguments(exc, ansiColorByStream.stderr);
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    return ExitCode.InvalidArgument;
  }
  let commandFunction;
  try {
    const loaded = await loader();
    if (typeof loaded === "function") {
      commandFunction = loaded;
    } else {
      commandFunction = loaded.default;
    }
  } catch (exc) {
    const errorMessage = errorFormatting.exceptionWhileLoadingCommandFunction(exc, ansiColorByStream.stderr);
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    return ExitCode.CommandLoadError;
  }
  try {
    const result = await commandFunction.call(context, ...parsedArguments);
    if (result instanceof Error) {
      const errorMessage = errorFormatting.commandErrorResult(result, ansiColorByStream.stderr);
      context.process.stderr.write(
        ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
      );
      if (determineExitCode) {
        return determineExitCode(result);
      }
      return ExitCode.CommandRunError;
    }
  } catch (exc) {
    const errorMessage = errorFormatting.exceptionWhileRunningCommand(exc, ansiColorByStream.stderr);
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    if (determineExitCode) {
      return determineExitCode(exc);
    }
    return ExitCode.CommandRunError;
  }
  return ExitCode.Success;
}
var RouteMapSymbol = /* @__PURE__ */ Symbol("RouteMap");
var CommandSymbol = /* @__PURE__ */ Symbol("Command");
function buildRouteScanner(root, config, startingPrefix, additionalFlags) {
  const prefix = [...startingPrefix];
  const unprocessedInputs = [];
  const flags = {};
  for (const additionalFlag of additionalFlags) {
    flags[additionalFlag.name] = additionalFlag;
  }
  const aliases = {};
  for (const additionalFlag of additionalFlags) {
    if (additionalFlag.aliases) {
      for (const alias of additionalFlag.aliases) {
        aliases[alias] = additionalFlag.name;
      }
    }
  }
  const resolvedAliases = resolveAliases(flags, aliases, config.caseStyle);
  let activeFlag;
  let parent;
  let current = root;
  let target;
  let treatInputsAsArguments = false;
  return {
    next: (input) => {
      if (!treatInputsAsArguments && config.allowArgumentEscapeSequence && input === "--") {
        treatInputsAsArguments = true;
        unprocessedInputs.push(input);
        return;
      }
      if (!treatInputsAsArguments && !activeFlag) {
        try {
          const nextFlags = findFlagsByArgument(input, flags, {}, resolvedAliases, config);
          for (const currentFlag of nextFlags) {
            if (!currentFlag[1].global && current !== root) {
              continue;
            }
            activeFlag = currentFlag[1];
            target = current;
            return;
          }
        } catch {
        }
      }
      if (target || treatInputsAsArguments) {
        unprocessedInputs.push(input);
        return;
      }
      if (current.kind === CommandSymbol) {
        target = current;
        unprocessedInputs.push(input);
        return;
      }
      const camelCaseRouteName = convertKebabCaseToCamelCase(input);
      let internalRouteName = input;
      let next2 = current.getRoutingTargetForInput(internalRouteName);
      if (config.caseStyle === "allow-kebab-for-camel" && !next2) {
        next2 = current.getRoutingTargetForInput(camelCaseRouteName);
        if (next2) {
          internalRouteName = camelCaseRouteName;
        }
      }
      if (!next2) {
        const defaultCommand = current.getDefaultCommand();
        unprocessedInputs.push(input);
        if (defaultCommand) {
          parent = [current, ""];
          current = defaultCommand;
          return;
        }
        return { input, routeMap: current };
      }
      parent = [current, input];
      current = next2;
      prefix.push(input);
    },
    finish: () => {
      target = target ?? current;
      if (target.kind === RouteMapSymbol && !activeFlag) {
        const defaultCommand = target.getDefaultCommand();
        if (defaultCommand) {
          parent = [target, ""];
          target = defaultCommand;
        }
      }
      const aliases2 = parent ? parent[0].getOtherAliasesForInput(parent[1], config.caseStyle) : { original: [], "convert-camel-to-kebab": [] };
      return {
        target,
        unprocessedInputs,
        prefix,
        aliases: aliases2,
        activeFlag
      };
    }
  };
}
function checkEnvironmentVariable(process2, varName) {
  const value = process2.env?.[varName];
  return typeof value === "string" && looseBooleanParser(value);
}
var text_en = {
  headers: {
    usage: "USAGE",
    aliases: "ALIASES",
    commands: "COMMANDS",
    flags: "FLAGS",
    arguments: "ARGUMENTS"
  },
  keywords: {
    default: "default =",
    separator: "separator ="
  },
  briefs: {
    help: "Print help information and exit",
    helpAll: "Print help information (including hidden commands/flags) and exit",
    version: "Print version information and exit",
    argumentEscapeSequence: "All subsequent inputs should be interpreted as arguments"
  },
  noCommandRegisteredForInput({ input, corrections }) {
    const errorMessage = `No command registered for \`${input}\``;
    if (corrections.length > 0) {
      const formattedCorrections = joinWithGrammar(corrections, {
        kind: "conjunctive",
        conjunction: "or",
        serialComma: true
      });
      return `${errorMessage}, did you mean ${formattedCorrections}?`;
    } else {
      return errorMessage;
    }
  },
  noTextAvailableForLocale({ requestedLocale, defaultLocale }) {
    return `Application does not support "${requestedLocale}" locale, defaulting to "${defaultLocale}"`;
  },
  exceptionWhileParsingArguments(exc) {
    if (exc instanceof ArgumentScannerError) {
      return formatMessageForArgumentScannerError(exc, {});
    }
    return `Unable to parse arguments, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileLoadingCommandFunction(exc) {
    return `Unable to load command function, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileLoadingCommandContext(exc) {
    return `Unable to load command context, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileRunningCommand(exc) {
    return `Command failed, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileRunningIntegrationHook({ exception, hook, integration: integration2 }) {
    return `Unexpected exception thrown by '${integration2}' integration during '${hook}' hook.
${(this.formatException ?? formatException)(exception)}`;
  },
  exceptionWhileRunningIntegrationFlag({ exception, integration: integration2 }) {
    return `Unexpected exception thrown by "--${integration2}" flag from the '${integration2}' integration.
${(this.formatException ?? formatException)(exception)}`;
  },
  commandErrorResult(err) {
    return err.message;
  },
  currentVersionIsNotLatest({ currentVersion, latestVersion, upgradeCommand }) {
    if (upgradeCommand) {
      return `Latest available version is ${latestVersion} (currently running ${currentVersion}), upgrade with "${upgradeCommand}"`;
    }
    return `Latest available version is ${latestVersion} (currently running ${currentVersion})`;
  }
};
function defaultTextLoader(locale) {
  if (locale.startsWith("en")) {
    return text_en;
  }
}
function shouldUseAnsiColor(process2, stream, config) {
  return !config.disableAnsiColor && !checkEnvironmentVariable(process2, "STRICLI_NO_COLOR") && (stream.getColorDepth?.(process2.env) ?? 1) >= 4;
}
function shouldUseAnsiColorForStreams(process2, config) {
  return {
    stdout: shouldUseAnsiColor(process2, process2.stdout, config),
    stderr: shouldUseAnsiColor(process2, process2.stderr, config)
  };
}
function validateCaseStyleCompatibility(scan, display) {
  if (scan === "original" && display === "convert-camel-to-kebab") {
    throw new Error("Cannot convert route and flag names on display (convert-camel-to-kebab) but scan as original");
  }
}
function help({
  alias = "h",
  includeHidden = false,
  formatting,
  ...config
}) {
  return {
    validate(_root, config2) {
      validateCaseStyleCompatibility(config2.scanner.caseStyle, formatting.caseStyle);
    },
    flag: {
      ...config,
      global: true,
      aliases: alias === false ? [] : [alias],
      async run(app2, { text: text4, ansiColorByStream, result, additionalFlags }) {
        this.process.stdout.write(
          result.target.formatHelp({
            prefix: result.prefix,
            additionalFlags,
            includeArgumentEscapeSequenceFlag: app2.config.scanner.allowArgumentEscapeSequence,
            includeHidden,
            config: formatting,
            aliases: result.aliases[formatting.caseStyle],
            text: text4,
            ansiColor: ansiColorByStream.stdout
          })
        );
      }
    }
  };
}
function version({
  info,
  alias = "v",
  hook = "app:start",
  ...config
}) {
  let versionCheck;
  if (info.getLatestVersion) {
    const getLatestVersion = info.getLatestVersion;
    versionCheck = async function({ text: text4, ansiColorByStream }) {
      if (checkEnvironmentVariable(this.process, "STRICLI_SKIP_VERSION_CHECK")) {
        return;
      }
      let currentVersion;
      if ("currentVersion" in info) {
        currentVersion = info.currentVersion;
      } else {
        currentVersion = await info.getCurrentVersion.call(this);
      }
      const latestVersion = await getLatestVersion.call(this, currentVersion);
      if (latestVersion && currentVersion !== latestVersion) {
        const warningMessage = text4.currentVersionIsNotLatest({
          currentVersion,
          latestVersion,
          upgradeCommand: info.upgradeCommand,
          ansiColor: ansiColorByStream.stderr
        });
        this.process.stderr.write(
          ansiColorByStream.stderr ? `\x1B[1m\x1B[33m${warningMessage}\x1B[39m\x1B[22m
` : `${warningMessage}
`
        );
      }
    };
  }
  return {
    hooks: versionCheck ? { [hook]: versionCheck } : {},
    flag: {
      ...config,
      defaultForRouteMap: false,
      global: false,
      aliases: alias === false ? [] : [alias],
      async run() {
        let currentVersion;
        if ("currentVersion" in info) {
          currentVersion = info.currentVersion;
        } else {
          currentVersion = await info.getCurrentVersion.call(this);
        }
        this.process.stdout.write(currentVersion + "\n");
      }
    }
  };
}
async function runHook(integrations, hookName, context, args) {
  for (const [name, integration2] of Object.entries(integrations)) {
    const hook = integration2.hooks?.[hookName];
    if (hook) {
      try {
        await hook.call(context, args);
      } catch (exc) {
        const errorMessage = args.text.exceptionWhileRunningIntegrationHook({
          exception: exc,
          hook: hookName,
          integration: name,
          ansiColor: args.ansiColorByStream.stderr
        });
        context.process.stderr.write(
          args.ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
        );
        return ExitCode.IntegrationError;
      }
    }
  }
}
function checkIntegrationsForCollisions(integrations, caseStyle) {
  let routeMapDefault;
  const flagNames = new Set(Object.keys(integrations));
  const aliases = /* @__PURE__ */ new Map();
  for (const [name, integration2] of Object.entries(integrations)) {
    if (caseStyle === "allow-kebab-for-camel") {
      const camelCase = convertKebabCaseToCamelCase(name);
      if (camelCase !== name && flagNames.has(camelCase)) {
        throw new InternalError(
          `Multiple integrations are trying to use the same flag name (with 'allow-kebab-for-camel'): '${name}' and '${camelCase}'`
        );
      }
    }
    if (integration2.flag) {
      if (integration2.flag.defaultForRouteMap) {
        if (routeMapDefault) {
          throw new InternalError(
            `Multiple integrations provide a default flag for route maps: '${routeMapDefault}' and '${name}'`
          );
        }
        routeMapDefault = name;
      }
      for (const alias of integration2.flag.aliases ?? []) {
        const flagForAlias = aliases.get(alias);
        if (flagForAlias) {
          throw new InternalError(
            `Multiple integrations are trying to use the same flag alias "-${alias}": '${flagForAlias}' and '${name}'`
          );
        }
        aliases.set(alias, name);
      }
    }
  }
}
function checkIntegrationsForFlagNameConflicts(root, additionalFlags, caseStyle) {
  function checkForConflicts(target, prefix) {
    if (target.kind === CommandSymbol) {
      const relevantFlags = root === target ? additionalFlags : additionalFlags.filter(({ global }) => global);
      for (const { name, aliases } of relevantFlags) {
        if (target.usesFlag(name, caseStyle)) {
          throw new InternalError(
            `'${name}' integration provides a flag that would override: "${[...prefix, `--${name}`].join(" ")}"`
          );
        }
        for (const alias of aliases ?? []) {
          if (target.usesFlag(alias, caseStyle)) {
            throw new InternalError(
              `'${name}' integration provides a flag with an alias that would override: "${[...prefix, `-${alias}`].join(" ")}"`
            );
          }
        }
      }
    } else {
      for (const entry of target.getAllEntries()) {
        checkForConflicts(entry.target, [...prefix, entry.name.original]);
      }
    }
  }
  checkForConflicts(root, []);
}
function gatherAdditionalFlagsFromIntegrations(integrations) {
  const flags = [];
  for (const [name, integration2] of Object.entries(integrations)) {
    if (integration2.flag) {
      flags.push({ ...integration2.flag, name });
    }
  }
  return flags;
}
function validateIntegrations(integrations, root, config) {
  for (const [name, integration2] of Object.entries(integrations)) {
    try {
      integration2.validate?.(root, config);
    } catch (exc) {
      throw new InternalError(`Integration '${name}' failed validation: ${String(exc)}`, { cause: exc });
    }
  }
}
function gatherDefaultIntegrations(config, text4) {
  const integrations = {
    help: help({
      brief: text4.briefs.help,
      alias: "h",
      defaultForRouteMap: true,
      includeHidden: false,
      formatting: config.documentation
    }),
    helpAll: help({
      brief: text4.briefs.helpAll,
      alias: "H",
      hidden: !config.documentation.alwaysShowHelpAllFlag,
      includeHidden: true,
      formatting: config.documentation
    })
  };
  if (config.versionInfo) {
    integrations["version"] = version({
      brief: text4.briefs.version,
      info: config.versionInfo,
      alias: "v",
      hook: "app:start"
    });
  }
  return integrations;
}
async function runApplication(app2, rawInputs, context) {
  const ansiColorByStream = shouldUseAnsiColorForStreams(context.process, app2.config.documentation);
  let text4 = app2.defaultText;
  if (context.locale && "loadText" in app2.config.localization) {
    const localeText = app2.config.localization.loadText(context.locale);
    if (localeText) {
      text4 = localeText;
    } else {
      const warningMessage = text4.noTextAvailableForLocale({
        requestedLocale: context.locale,
        defaultLocale: app2.config.localization.defaultLocale,
        ansiColor: ansiColorByStream.stderr
      });
      context.process.stderr.write(
        ansiColorByStream.stderr ? `\x1B[1m\x1B[33m${warningMessage}\x1B[39m\x1B[22m
` : `${warningMessage}
`
      );
    }
  }
  const hookStartExitCode = await runHook(app2.integrations, "app:start", context, {
    text: text4,
    ansiColorByStream
  });
  if (typeof hookStartExitCode === "number") {
    return hookStartExitCode;
  }
  const exitCode = await scanInputsAndRunTarget(app2, rawInputs, context, text4, ansiColorByStream);
  const hookEndExitCode = await runHook(app2.integrations, "app:end", context, {
    text: text4,
    ansiColorByStream,
    exitCode
  });
  if (typeof hookEndExitCode === "number") {
    return hookEndExitCode;
  }
  return exitCode;
}
async function scanInputsAndRunTarget(app2, rawInputs, context, text4, ansiColorByStream) {
  const additionalFlags = gatherAdditionalFlagsFromIntegrations(app2.integrations);
  const inputs = rawInputs.slice();
  const scanner = buildRouteScanner(app2.root, app2.config.scanner, [app2.config.name], additionalFlags);
  let error;
  while (inputs.length > 0 && !error) {
    const arg = inputs.shift();
    error = scanner.next(arg);
  }
  if (error) {
    const routeNames = listAllRouteNamesAndAliasesForScan(
      error.routeMap,
      app2.config.scanner.caseStyle,
      app2.config.completion
    );
    const corrections = filterClosestAlternatives(error.input, routeNames, app2.config.scanner.distanceOptions).map(
      (str) => `\`${str}\``
    );
    const errorMessage = text4.noCommandRegisteredForInput({
      input: error.input,
      corrections,
      ansiColor: ansiColorByStream.stderr
    });
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    return ExitCode.UnknownCommand;
  }
  let { activeFlag, ...result } = scanner.finish();
  if (activeFlag || result.target.kind === RouteMapSymbol) {
    if (!activeFlag) {
      activeFlag = additionalFlags.find((flag3) => flag3.defaultForRouteMap);
    }
    if (activeFlag) {
      let additionalFlagsForTarget = additionalFlags;
      if (result.target !== app2.root) {
        additionalFlagsForTarget = additionalFlagsForTarget.filter((flag3) => flag3.global);
      }
      try {
        await activeFlag.run.call(context, app2, {
          text: text4,
          ansiColorByStream,
          result,
          additionalFlags: additionalFlagsForTarget
        });
      } catch (exc) {
        const errorMessage = text4.exceptionWhileRunningIntegrationFlag({
          exception: exc,
          ansiColor: ansiColorByStream.stderr,
          integration: activeFlag.name
        });
        context.process.stderr.write(
          ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
        );
        return ExitCode.IntegrationError;
      }
    }
    return ExitCode.Success;
  }
  let commandContext;
  if ("forCommand" in context) {
    try {
      commandContext = await context.forCommand({ prefix: result.prefix });
    } catch (exc) {
      const errorMessage = text4.exceptionWhileLoadingCommandContext(exc, ansiColorByStream.stderr);
      context.process.stderr.write(
        ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m` : errorMessage
      );
      return ExitCode.ContextLoadError;
    }
  } else {
    commandContext = context;
  }
  const hookStartExitCode = await runHook(app2.integrations, "command:start", commandContext, {
    text: text4,
    ansiColorByStream,
    result
  });
  if (typeof hookStartExitCode === "number") {
    return hookStartExitCode;
  }
  const exitCode = await runCommand(result.target, {
    context: commandContext,
    inputs: result.unprocessedInputs,
    scannerConfig: app2.config.scanner,
    errorFormatting: text4,
    determineExitCode: app2.config.determineExitCode,
    ansiColorByStream
  });
  const hookEndExitCode = await runHook(app2.integrations, "command:end", commandContext, {
    text: text4,
    ansiColorByStream,
    result,
    exitCode
  });
  if (typeof hookEndExitCode === "number") {
    return hookEndExitCode;
  }
  return exitCode;
}
function hasDefault(flag3) {
  return "default" in flag3 && typeof flag3.default !== "undefined";
}
function isOptionalAtRuntime(flag3) {
  return flag3.optional ?? hasDefault(flag3);
}
function withDefaultFormattingConfiguration(config, scannerCaseStyle) {
  let displayCaseStyle;
  if (config.caseStyle) {
    displayCaseStyle = config.caseStyle;
  } else if (scannerCaseStyle === "allow-kebab-for-camel") {
    displayCaseStyle = "convert-camel-to-kebab";
  } else {
    displayCaseStyle = scannerCaseStyle;
  }
  validateCaseStyleCompatibility(scannerCaseStyle, displayCaseStyle);
  return {
    useAliasInUsageLine: config.useAliasInUsageLine ?? false,
    onlyRequiredInUsageLine: config.onlyRequiredInUsageLine ?? false,
    caseStyle: displayCaseStyle
  };
}
function wrapRequiredFlag(text4) {
  return `(${text4})`;
}
function wrapOptionalFlag(text4) {
  return `[${text4}]`;
}
function wrapVariadicFlag(text4) {
  return `${text4}...`;
}
function wrapRequiredParameter(text4) {
  return `<${text4}>`;
}
function wrapOptionalParameter(text4) {
  return `[<${text4}>]`;
}
function wrapVariadicParameter(text4) {
  return `<${text4}>...`;
}
function formatUsageLineForParameters(parameters, args) {
  const flagsUsage = Object.entries(parameters.flags ?? {}).filter(([, flag3]) => {
    if (flag3.hidden) {
      return false;
    }
    if (args.config.onlyRequiredInUsageLine && isOptionalAtRuntime(flag3)) {
      return false;
    }
    return true;
  }).map(([name, flag3]) => {
    let displayName = args.config.caseStyle === "convert-camel-to-kebab" ? `--${convertCamelCaseToKebabCase(name)}` : `--${name}`;
    if (parameters.aliases && args.config.useAliasInUsageLine) {
      const aliases = Object.entries(parameters.aliases).filter((entry) => entry[1] === name);
      if (aliases.length === 1 && aliases[0]) {
        displayName = `-${aliases[0][0]}`;
      }
    }
    if (flag3.kind === "boolean") {
      return [flag3, displayName];
    }
    if (flag3.kind === "enum" && typeof flag3.placeholder !== "string") {
      return [flag3, `${displayName} ${flag3.values.join("|")}`];
    }
    const placeholder = flag3.placeholder ?? "value";
    return [flag3, `${displayName} ${placeholder}`];
  }).map(([flag3, usage]) => {
    if (flag3.kind === "parsed" && flag3.variadic) {
      if (isOptionalAtRuntime(flag3)) {
        return wrapVariadicFlag(wrapOptionalFlag(usage));
      }
      return wrapVariadicFlag(wrapRequiredFlag(usage));
    }
    if (isOptionalAtRuntime(flag3)) {
      return wrapOptionalFlag(usage);
    }
    return wrapRequiredFlag(usage);
  });
  let positionalUsage = [];
  const positional = parameters.positional;
  if (positional) {
    if (positional.kind === "array") {
      positionalUsage = [wrapVariadicParameter(positional.parameter.placeholder ?? "args")];
    } else {
      let parameters2 = positional.parameters;
      if (args.config.onlyRequiredInUsageLine) {
        parameters2 = parameters2.filter((param) => !param.optional && typeof param.default === "undefined");
      }
      positionalUsage = parameters2.map((param, i) => {
        const argName = param.placeholder ?? `arg${i + 1}`;
        return param.optional || typeof param.default !== "undefined" ? wrapOptionalParameter(argName) : wrapRequiredParameter(argName);
      });
    }
  }
  return [...args.prefix, ...flagsUsage, ...positionalUsage].join(" ");
}
function formatForDisplay(flagName, displayCaseStyle) {
  if (displayCaseStyle === "convert-camel-to-kebab") {
    return convertCamelCaseToKebabCase(flagName);
  }
  return flagName;
}
function formatAsNegated(flagName, displayCaseStyle) {
  if (displayCaseStyle === "convert-camel-to-kebab") {
    return `no-${convertCamelCaseToKebabCase(flagName)}`;
  }
  return `no${flagName[0].toUpperCase()}${flagName.slice(1)}`;
}
function withDefaults(config) {
  const scannerCaseStyle = config.scanner?.caseStyle ?? "original";
  const scannerConfig = {
    caseStyle: scannerCaseStyle,
    allowArgumentEscapeSequence: config.scanner?.allowArgumentEscapeSequence ?? false,
    distanceOptions: config.scanner?.distanceOptions ?? {
      threshold: 7,
      weights: {
        insertion: 1,
        deletion: 3,
        substitution: 2,
        transposition: 0
      }
    }
  };
  const documentationConfig = {
    alwaysShowHelpAllFlag: config.documentation?.alwaysShowHelpAllFlag ?? false,
    disableAnsiColor: config.documentation?.disableAnsiColor ?? false,
    ...withDefaultFormattingConfiguration(config.documentation ?? {}, scannerCaseStyle)
  };
  const completionConfig = {
    includeAliases: config.completion?.includeAliases ?? documentationConfig.useAliasInUsageLine,
    includeHiddenRoutes: config.completion?.includeHiddenRoutes ?? false,
    ...config.completion
  };
  return {
    ...config,
    scanner: scannerConfig,
    completion: completionConfig,
    documentation: documentationConfig,
    localization: {
      defaultLocale: "en",
      loadText: defaultTextLoader,
      ...config.localization
    }
  };
}
function buildApplication(root, appConfig, integrations) {
  const config = withDefaults(appConfig);
  let defaultText;
  if ("text" in config.localization) {
    defaultText = config.localization.text;
  } else {
    const text4 = config.localization.loadText(config.localization.defaultLocale);
    if (!text4) {
      throw new InternalError(`No text available for the default locale "${config.localization.defaultLocale}"`);
    }
    defaultText = text4;
  }
  if (integrations) {
    checkIntegrationsForCollisions(integrations, config.scanner.caseStyle);
  } else {
    integrations = gatherDefaultIntegrations(config, defaultText);
  }
  const additionalFlags = gatherAdditionalFlagsFromIntegrations(integrations);
  checkIntegrationsForFlagNameConflicts(root, additionalFlags, config.scanner.caseStyle);
  validateIntegrations(integrations, root, config);
  return {
    root,
    config,
    defaultText,
    integrations
  };
}
function formatRowForAdditionalFlag(flag3, caseStyle) {
  return {
    aliases: flag3.aliases ? flag3.aliases.map((alias) => `-${alias}`).join(" ") : "",
    flagName: `--${formatForDisplay(flag3.name, caseStyle)}`,
    brief: flag3.brief,
    hidden: flag3.hidden
  };
}
function formatDocumentationForFlagParameters(flags, aliases, args) {
  const { keywords } = args.text;
  const visibleFlags = Object.entries(flags).filter(([, flag3]) => {
    if (flag3.hidden && !args.includeHidden) {
      return false;
    }
    return true;
  });
  const atLeastOneOptional = visibleFlags.some(([, flag3]) => isOptionalAtRuntime(flag3));
  const rows2 = visibleFlags.map(([name, flag3]) => {
    const aliasStrings = Object.entries(aliases).filter((entry) => entry[1] === name).map(([alias]) => `-${alias}`);
    let flagName = "--" + formatForDisplay(name, args.config.caseStyle);
    if (flag3.kind === "boolean" && flag3.default !== false && flag3.withNegated !== false) {
      const negatedFlagName = formatAsNegated(name, args.config.caseStyle);
      flagName = `${flagName}/--${negatedFlagName}`;
    }
    if (isOptionalAtRuntime(flag3)) {
      flagName = `[${flagName}]`;
    } else if (atLeastOneOptional) {
      flagName = ` ${flagName}`;
    }
    if (flag3.kind === "parsed" && flag3.variadic) {
      flagName = `${flagName}...`;
    }
    const suffixParts = [];
    if (flag3.kind === "enum") {
      const choices = flag3.values.join("|");
      suffixParts.push(choices);
    }
    if (hasDefault(flag3)) {
      const defaultKeyword = args.ansiColor ? `\x1B[2m${keywords.default}\x1B[22m` : keywords.default;
      let defaultValue;
      if (Array.isArray(flag3.default)) {
        if (flag3.default.length === 0) {
          defaultValue = "[]";
        } else {
          const separator = "variadic" in flag3 && typeof flag3.variadic === "string" ? flag3.variadic : " ";
          defaultValue = flag3.default.join(separator);
        }
      } else {
        defaultValue = flag3.default === "" ? `""` : String(flag3.default);
      }
      suffixParts.push(`${defaultKeyword} ${defaultValue}`);
    }
    if ("variadic" in flag3 && typeof flag3.variadic === "string") {
      const separatorKeyword = args.ansiColor ? `\x1B[2m${keywords.separator}\x1B[22m` : keywords.separator;
      suffixParts.push(`${separatorKeyword} ${flag3.variadic}`);
    }
    const suffix = suffixParts.length > 0 ? `[${suffixParts.join(", ")}]` : void 0;
    return {
      aliases: aliasStrings.join(" "),
      flagName,
      brief: flag3.brief,
      suffix,
      hidden: flag3.hidden
    };
  });
  for (const flag3 of args.additionalFlags) {
    if (flag3.hidden && !args.includeHidden) {
      continue;
    }
    const row = formatRowForAdditionalFlag(flag3, args.config.caseStyle);
    rows2.push({
      ...row,
      flagName: atLeastOneOptional ? ` ${row.flagName}` : row.flagName
    });
  }
  if (args.includeArgumentEscapeSequenceFlag) {
    rows2.push({
      aliases: "",
      flagName: atLeastOneOptional ? " --" : "--",
      brief: args.text.briefs.argumentEscapeSequence
    });
  }
  return formatRowsWithColumns(
    rows2.map((row) => {
      if (!args.ansiColor) {
        return [row.aliases, row.flagName, row.brief, row.suffix ?? ""];
      }
      return [
        row.hidden ? `\x1B[2m${row.aliases}\x1B[22m` : `\x1B[1m${row.aliases}\x1B[22m`,
        row.hidden ? `\x1B[2m${row.flagName}\x1B[22m` : `\x1B[1m${row.flagName}\x1B[22m`,
        row.hidden ? `\x1B[2;3m${row.brief}\x1B[22;23m` : `\x1B[;;3m${row.brief}\x1B[;;;23m`,
        row.suffix ?? ""
      ];
    }),
    [" ", "  ", " "]
  );
}
function* generateUsageLinesForAdditionalFlags(flags, includeHidden, caseStyle, useAliasInUsageLine) {
  for (const flag3 of flags) {
    if (flag3.hidden && !includeHidden) {
      continue;
    }
    if (useAliasInUsageLine && flag3.aliases && flag3.aliases.length > 0) {
      yield `-${flag3.aliases[0]}`;
    } else {
      yield `--${formatForDisplay(flag3.name, caseStyle)}`;
    }
  }
}
function formatDocumentationForPositionalParameters(positional, args) {
  if (positional.kind === "array") {
    const name = positional.parameter.placeholder ?? "args";
    const argName = args.ansiColor ? `\x1B[1m${name}...\x1B[22m` : `${name}...`;
    const brief = args.ansiColor ? `\x1B[3m${positional.parameter.brief}\x1B[23m` : positional.parameter.brief;
    return formatRowsWithColumns([[argName, brief]], ["  "]);
  }
  const { keywords } = args.text;
  const atLeastOneOptional = positional.parameters.some((def) => def.optional);
  return formatRowsWithColumns(
    positional.parameters.map((def, i) => {
      let name = def.placeholder ?? `arg${i + 1}`;
      let suffix;
      if (def.optional) {
        name = `[${name}]`;
      } else if (atLeastOneOptional) {
        name = ` ${name}`;
      }
      if (def.default) {
        const defaultKeyword = args.ansiColor ? `\x1B[2m${keywords.default}\x1B[22m` : keywords.default;
        suffix = `[${defaultKeyword} ${def.default}]`;
      }
      return [
        args.ansiColor ? `\x1B[1m${name}\x1B[22m` : name,
        args.ansiColor ? `\x1B[3m${def.brief}\x1B[23m` : def.brief,
        suffix ?? ""
      ];
    }),
    ["  ", " "]
  );
}
function* generateCommandHelpLines(parameters, docs, args) {
  const { brief, fullDescription, customUsage } = docs;
  const { headers } = args.text;
  const prefix = args.prefix.join(" ");
  yield args.ansiColor ? `\x1B[4m${headers.usage}\x1B[24m` : headers.usage;
  if (customUsage) {
    for (const usage of customUsage) {
      if (typeof usage === "string") {
        yield `  ${prefix} ${usage}`;
      } else {
        const brief2 = args.ansiColor ? `\x1B[3m${usage.brief}\x1B[23m` : usage.brief;
        yield `  ${prefix} ${usage.input}
    ${brief2}`;
      }
    }
  } else {
    yield `  ${formatUsageLineForParameters(parameters, args)}`;
  }
  for (const line of generateUsageLinesForAdditionalFlags(
    args.additionalFlags,
    args.includeHidden,
    args.config.caseStyle,
    args.config.useAliasInUsageLine
  )) {
    yield `  ${prefix} ${line}`;
  }
  yield "";
  yield fullDescription ?? brief;
  if (args.aliases && args.aliases.length > 0) {
    const aliasPrefix = args.prefix.slice(0, -1).join(" ");
    yield "";
    yield args.ansiColor ? `\x1B[4m${headers.aliases}\x1B[24m` : headers.aliases;
    for (const alias of args.aliases) {
      yield `  ${aliasPrefix} ${alias}`;
    }
  }
  yield "";
  yield args.ansiColor ? `\x1B[4m${headers.flags}\x1B[24m` : headers.flags;
  for (const line of formatDocumentationForFlagParameters(parameters.flags ?? {}, parameters.aliases ?? {}, args)) {
    yield `  ${line}`;
  }
  const positional = parameters.positional ?? { kind: "tuple", parameters: [] };
  if (positional.kind === "array" || positional.parameters.length > 0) {
    yield "";
    yield args.ansiColor ? `\x1B[4m${headers.arguments}\x1B[24m` : headers.arguments;
    for (const line of formatDocumentationForPositionalParameters(positional, args)) {
      yield `  ${line}`;
    }
  }
}
function* asNegationFlagNames(flagName) {
  yield `no-${convertCamelCaseToKebabCase(flagName)}`;
  yield `no${flagName[0].toUpperCase()}${flagName.slice(1)}`;
}
function checkForNegationCollisions(flags) {
  const flagsAllowingNegation = Object.entries(flags).filter(([, flag3]) => flag3.kind === "boolean" && !flag3.optional);
  for (const [internalFlagName] of flagsAllowingNegation) {
    for (const negatedFlagName of asNegationFlagNames(internalFlagName)) {
      if (negatedFlagName in flags) {
        throw new InternalError(
          `Unable to allow negation for --${internalFlagName} as it conflicts with --${negatedFlagName}`
        );
      }
    }
  }
}
function checkForInvalidVariadicSeparators(flags) {
  for (const [internalFlagName, flag3] of Object.entries(flags)) {
    if ("variadic" in flag3 && typeof flag3.variadic === "string") {
      if (flag3.variadic.length < 1) {
        throw new InternalError(
          `Unable to use "" as variadic separator for --${internalFlagName} as it is empty`
        );
      }
      if (/\s/.test(flag3.variadic)) {
        throw new InternalError(
          `Unable to use "${flag3.variadic}" as variadic separator for --${internalFlagName} as it contains whitespace`
        );
      }
    }
  }
}
function buildCommand(builderArgs) {
  const { flags = {}, aliases = {} } = builderArgs.parameters;
  checkForNegationCollisions(flags);
  checkForInvalidVariadicSeparators(flags);
  let loader;
  if ("func" in builderArgs) {
    loader = async () => builderArgs.func;
  } else {
    loader = builderArgs.loader;
  }
  return {
    kind: CommandSymbol,
    loader,
    parameters: builderArgs.parameters,
    get brief() {
      return builderArgs.docs.brief;
    },
    /* v8 ignore next -- @preserve */
    get fullDescription() {
      return builderArgs.docs.fullDescription;
    },
    formatUsageLine: (args) => {
      return formatUsageLineForParameters(builderArgs.parameters, args);
    },
    formatHelp: (args) => {
      const lines = [
        ...generateCommandHelpLines(builderArgs.parameters, builderArgs.docs, args)
      ];
      const text4 = lines.join("\n");
      return text4 + "\n";
    },
    usesFlag: (flagName, caseStyle) => {
      if (caseStyle === "allow-kebab-for-camel") {
        const kebabCase = convertCamelCaseToKebabCase(flagName);
        if (kebabCase in flags) {
          return true;
        }
      }
      return Boolean(flagName in flags || flagName in aliases);
    }
  };
}
function* generateRouteMapHelpLines(routes, docs, args) {
  const { brief, fullDescription, hideRoute } = docs;
  const { headers } = args.text;
  yield args.ansiColor ? `\x1B[4m${headers.usage}\x1B[24m` : headers.usage;
  for (const [name, route] of Object.entries(routes)) {
    if (!hideRoute || !hideRoute[name] || args.includeHidden) {
      const externalRouteName = args.config.caseStyle === "convert-camel-to-kebab" ? convertCamelCaseToKebabCase(name) : name;
      yield `  ${route.formatUsageLine({
        ...args,
        prefix: [...args.prefix, externalRouteName]
      })}`;
    }
  }
  const prefix = args.prefix.join(" ");
  for (const line of generateUsageLinesForAdditionalFlags(
    args.additionalFlags,
    args.includeHidden,
    args.config.caseStyle,
    args.config.useAliasInUsageLine
  )) {
    yield `  ${prefix} ${line}`;
  }
  yield "";
  yield fullDescription ?? brief;
  if (args.aliases && args.aliases.length > 0) {
    const aliasPrefix = args.prefix.slice(0, -1).join(" ");
    yield "";
    yield args.ansiColor ? `\x1B[4m${headers.aliases}\x1B[24m` : headers.aliases;
    for (const alias of args.aliases) {
      yield `  ${aliasPrefix} ${alias}`;
    }
  }
  yield "";
  yield args.ansiColor ? `\x1B[4m${headers.flags}\x1B[24m` : headers.flags;
  for (const line of formatDocumentationForFlagParameters({}, {}, args)) {
    yield `  ${line}`;
  }
  yield "";
  yield args.ansiColor ? `\x1B[4m${headers.commands}\x1B[24m` : headers.commands;
  const visibleRoutes = Object.entries(routes).filter(
    ([name]) => !hideRoute || !hideRoute[name] || args.includeHidden
  );
  const rows2 = visibleRoutes.map(([internalRouteName, route]) => {
    const externalRouteName = formatForDisplay(internalRouteName, args.config.caseStyle);
    return {
      routeName: externalRouteName,
      brief: route.brief,
      hidden: hideRoute && hideRoute[internalRouteName]
    };
  });
  const formattedRows = formatRowsWithColumns(
    rows2.map((row) => {
      if (!args.ansiColor) {
        return [row.routeName, row.brief];
      }
      return [
        row.hidden ? `\x1B[2m${row.routeName}\x1B[22m` : `\x1B[1m${row.routeName}\x1B[22m`,
        row.hidden ? `\x1B[2;3m${row.brief}\x1B[22;23m` : `\x1B[;;3m${row.brief}\x1B[;;;23m`
      ];
    }),
    ["  "]
  );
  for (const line of formattedRows) {
    yield `  ${line}`;
  }
}
function buildRouteMap({
  routes,
  defaultCommand: defaultCommandRoute,
  docs,
  aliases
}) {
  if (Object.entries(routes).length === 0) {
    throw new InternalError("Route map must contain at least one route");
  }
  const activeAliases = aliases ?? {};
  const aliasesByRoute = /* @__PURE__ */ new Map();
  for (const [alias, routeName] of Object.entries(activeAliases)) {
    if (alias in routes) {
      throw new InternalError(`Cannot use '${alias}' as an alias when a route with that name already exists`);
    }
    const routeAliases = aliasesByRoute.get(routeName) ?? [];
    aliasesByRoute.set(routeName, [...routeAliases, alias]);
  }
  const defaultCommand = defaultCommandRoute ? routes[defaultCommandRoute] : void 0;
  if (defaultCommand && defaultCommand.kind === RouteMapSymbol) {
    throw new InternalError(
      `Cannot use '${defaultCommandRoute}' as the default command because it is not a Command`
    );
  }
  const resolveRouteName = (input) => {
    if (input in activeAliases) {
      return activeAliases[input];
    } else if (input in routes) {
      return input;
    }
  };
  return {
    kind: RouteMapSymbol,
    get brief() {
      return docs.brief;
    },
    /* v8 ignore next -- @preserve */
    get fullDescription() {
      return docs.fullDescription;
    },
    formatUsageLine(args) {
      const routeNames = this.getAllEntries().filter((entry) => !entry.hidden).map((entry) => entry.name[args.config.caseStyle]);
      return `${args.prefix.join(" ")} ${routeNames.join("|")} ...`;
    },
    formatHelp: (args) => {
      const lines = [...generateRouteMapHelpLines(routes, docs, args)];
      const text4 = lines.join("\n");
      return text4 + "\n";
    },
    getDefaultCommand: () => {
      return defaultCommand;
    },
    getOtherAliasesForInput: (input, caseStyle) => {
      if (defaultCommandRoute) {
        if (input === defaultCommandRoute) {
          return {
            original: [""],
            "convert-camel-to-kebab": [""]
          };
        }
        if (input === "") {
          return {
            original: [defaultCommandRoute],
            "convert-camel-to-kebab": [defaultCommandRoute]
          };
        }
      }
      const camelInput = convertKebabCaseToCamelCase(input);
      let routeName = resolveRouteName(input);
      if (!routeName && caseStyle === "allow-kebab-for-camel") {
        routeName = resolveRouteName(camelInput);
      }
      if (!routeName) {
        return {
          original: [],
          "convert-camel-to-kebab": []
        };
      }
      const otherAliases = [routeName, ...aliasesByRoute.get(routeName) ?? []].filter(
        (alias) => alias !== input && alias !== camelInput
      );
      return {
        original: otherAliases,
        "convert-camel-to-kebab": otherAliases.map(convertCamelCaseToKebabCase)
      };
    },
    getRoutingTargetForInput: (input) => {
      const routeName = input in activeAliases ? activeAliases[input] : input;
      return routes[routeName];
    },
    getAllEntries() {
      const hiddenRoutes = docs.hideRoute;
      return Object.entries(routes).map(([originalRouteName, target]) => {
        return {
          name: {
            original: originalRouteName,
            "convert-camel-to-kebab": convertCamelCaseToKebabCase(originalRouteName)
          },
          target,
          aliases: aliasesByRoute.get(originalRouteName) ?? [],
          hidden: hiddenRoutes?.[originalRouteName] ?? false
        };
      });
    }
  };
}
async function run2(app2, inputs, context) {
  const exitCode = await runApplication(app2, inputs, context);
  context.process.exitCode ??= exitCode;
}

// domain/state.ts
var dispatchedType = "task.dispatched";
var noFacts = (feature, checkRoles2) => ({
  feature,
  checkRoles: checkRoles2,
  runId: "-",
  branch: "",
  base: "",
  closed: false,
  gates: {},
  workspaces: {},
  lastTicketIn: {},
  tickets: [],
  integrations: [],
  paths: {},
  links: {},
  synced: [],
  reports: [],
  dispatches: {},
  submissions: [],
  overrides: []
});
function taskOf(events, step) {
  const no = ticketNo(step.ticket);
  return events.findLast(
    ({ type, data }) => type === dispatchedType && data.ticket === no && data.role === step.role && data.round === step.round && data.attempt === step.attempt
  );
}
function fold(feature, events, checkRoles2) {
  const facts = events.reduce(apply, noFacts(feature, checkRoles2));
  return { ...facts, tasksOut: tasksOutOf(events), waiting: [], stage: stageOf(facts) };
}
function tasksOutOf(events) {
  const reported2 = new Set(events.filter(({ type }) => type === "report.submitted").map((event) => field(event, "orca_task_id")));
  const out = events.filter(({ type }) => type === dispatchedType).map((event) => ({
    no: ticketNo(field(event, "ticket")),
    id: field(event, "orca_task_id"),
    role: field(event, "role"),
    workspace: field(event, "workspace")
  })).filter(({ id }) => id && !reported2.has(id));
  return inOrder(out).map(({ no, ...task }) => ({ ...task, ticket: no }));
}
function holderOf({ tasksOut, workspaces }, no) {
  const path = workspaces[no];
  return tasksOut.find(({ ticket, workspace }) => ticket === no || Boolean(path) && workspace === path);
}
function apply(facts, event) {
  switch (event.type) {
    case "run.started": {
      return { ...facts, runId: event.runId, branch: field(event, "branch"), base: field(event, "base") };
    }
    case "tickets.planned": {
      const plan2 = event.data.tickets;
      const paths = Object.fromEntries(plan2.flatMap(({ no, path }) => path ? [[ticketNo(no), path]] : []));
      return { ...facts, gates: withoutGate2(facts.gates), tickets: planned(facts.tickets, event), paths: { ...facts.paths, ...paths } };
    }
    case "gate.opened": {
      return { ...facts, gates: { ...facts.gates, [field(event, "gate")]: "open" } };
    }
    case "gate.resolved": {
      return { ...facts, gates: { ...facts.gates, [field(event, "gate")]: event.data.approved === true ? "approved" : "rejected" } };
    }
    case "task.dispatched": {
      const path = field(event, "workspace");
      const no = ticketNo(field(event, "ticket"));
      const workspaces = path ? { ...facts.workspaces, [no]: path } : facts.workspaces;
      const lastTicketIn = path ? { ...facts.lastTicketIn, [path]: no } : facts.lastTicketIn;
      const task = { ticket: no, role: field(event, "role"), round: event.data.round, seq: event.seq, at: event.at };
      const dispatches = { ...facts.dispatches, [field(event, "orca_task_id")]: task };
      return { ...facts, workspaces, lastTicketIn, dispatches, gates: withoutGate2(facts.gates), tickets: dispatched(facts.tickets, event) };
    }
    case "report.submitted": {
      return withReport(withSubmission(facts, event), event);
    }
    case "ticket.integrated": {
      const no = field(event, "ticket");
      const commit = field(event, "commit");
      const integrations = [...facts.integrations, integrationOf(facts, no, event)];
      return { ...facts, integrations, tickets: facts.tickets.map((ticket) => ticket.no === no ? { ...ticket, integrated: commit } : ticket) };
    }
    case "tracker.synced": {
      const op = field(event, "op");
      const task = field(event, "task_id");
      const no = op.slice(op.indexOf(":") + 1);
      if (!task || facts.links[no] === task) {
        return { ...facts, synced: [...facts.synced, op] };
      }
      const synced = facts.synced.filter((made) => !made.startsWith(`status:${no}:`));
      return { ...facts, links: { ...facts.links, [no]: task }, synced: [...synced, op] };
    }
    case "policy.overridden": {
      return { ...facts, overrides: [...facts.overrides, field(event, "policy")] };
    }
    // Findings and the team repo's inbox (domain/inbox.ts): the Run goes on as before.
    case "retro.finding":
    case "feedback.received":
    case "feedback.triaged": {
      return facts;
    }
    case "run.closed": {
      return { ...facts, closed: true };
    }
  }
}
var withoutGate2 = (gates2) => Object.fromEntries(Object.entries(gates2).filter(([gate]) => gate !== "gate2"));
var ticketNo = (no) => String(no).padStart(2, "0");
var inOrder = (tickets) => tickets.toSorted((a, b) => a.no.localeCompare(b.no, "en", { numeric: true }));
function planned(tickets, event) {
  const plan2 = event.data.tickets;
  return inOrder(
    plan2.map(({ no, blocked_by = [] }) => ({
      round: 1,
      checks: {},
      ...tickets.find((ticket) => ticket.no === ticketNo(no)),
      no: ticketNo(no),
      blockedBy: blocked_by.map(ticketNo)
    }))
  );
}
function dispatched(tickets, event) {
  const no = ticketNo(field(event, "ticket"));
  const ticket = {
    // `team dispatch` refuses a ticket outside the plan; a recorded one still shows.
    ...tickets.find((known) => known.no === no) ?? { no, blockedBy: [], checks: {} },
    round: event.data.round,
    taskOut: { id: field(event, "orca_task_id"), role: field(event, "role") }
  };
  return inOrder([...tickets.filter((known) => known.no !== no), ticket]);
}
function withSubmission(facts, event) {
  const id = field(event, "orca_task_id");
  if (!Object.hasOwn(facts.dispatches, id)) {
    return facts;
  }
  const { ticket, role, round, at } = facts.dispatches[id];
  const ms = Date.parse(event.at) - Date.parse(at);
  const submission = { ticket, role, round, task: id, ms, seq: event.seq, verdict: field(event, "verdict"), commit: field(event, "commit") };
  return { ...facts, submissions: [...facts.submissions, submission] };
}
function integrationOf({ integrations, submissions, dispatches }, ticket, { seq, at }) {
  const earlier = integrations.filter((known) => known.ticket === ticket);
  const since = earlier.at(-1)?.seq ?? 0;
  const reported2 = new Set(submissions.map(({ task }) => task));
  const unreported = Object.entries(dispatches).filter(([id, sent]) => sent.ticket === ticket && sent.seq > since && !reported2.has(id)).length;
  const work = submissions.filter((given) => given.ticket === ticket && given.seq > since);
  return { ticket, n: earlier.length + 1, seq, at, work, unreported };
}
function withReport(facts, event) {
  const ticket = facts.tickets.find(({ taskOut: taskOut2 }) => taskOut2?.id === field(event, "orca_task_id"));
  if (!ticket?.taskOut) {
    return facts;
  }
  const { taskOut, integrated, ...rest } = ticket;
  const report = { role: taskOut.role, verdict: field(event, "verdict") };
  const isCheck = facts.checkRoles.includes(report.role);
  const isBuild = report.role === builder;
  const before = isBuild ? {} : ticket.checks;
  const checks = isCheck ? { ...before, [report.role]: report.verdict } : before;
  const newRound = !asksChanges(ticket) && asksChanges({ checks });
  const after = {
    ...rest,
    ...!isBuild && integrated !== void 0 && { integrated },
    ...isBuild && { build: report.verdict },
    report,
    checks,
    round: newRound ? ticket.round + 1 : ticket.round
  };
  return {
    ...facts,
    tickets: facts.tickets.map((known) => known === ticket ? after : known),
    reports: [...facts.reports, { ...report, seq: event.seq, ticket: ticket.no, path: field(event, "report_path"), commit: field(event, "commit") }]
  };
}
var builder = "builder";
var changesRequested = "changes requested";
var allPass = (verdicts2) => Object.keys(verdicts2).length > 0 && Object.values(verdicts2).every((verdict) => verdict === "pass");
var passed = ({ checks }) => allPass(checks);
var asksChanges = ({ checks }) => Object.values(checks).includes(changesRequested);
function stageOf({ closed, gates: gates2, tickets, checkRoles: checkRoles2, workspaces }) {
  if (closed) {
    return "closed";
  }
  const out = tickets.find(({ taskOut }) => taskOut);
  if (out) {
    return checkRoles2.includes(out.taskOut?.role ?? "") ? "reviewing" : "building";
  }
  if (gates2.gate1 !== "approved") {
    return gates2.gate1 === "open" ? "gate1" : "planning";
  }
  if (gates2.gate2 === "rejected") {
    return "judgement";
  }
  if (tickets.every((ticket) => landed(ticket, workspaces))) {
    return gates2.gate2 === "approved" ? "closing" : "gate2";
  }
  const { decide, fix, review, build } = openWork(tickets, workspaces);
  if (decide.length > 0) {
    return "judgement";
  }
  if (fix.length > 0) {
    return "fixing";
  }
  if (review.length > 0) {
    return "reviewing";
  }
  if (build.length > 0) {
    return "building";
  }
  return tickets.some((ticket) => unmerged(ticket, workspaces)) ? "integrating" : "judgement";
}
var unmerged = (ticket, workspaces) => passed(ticket) && ticket.integrated === void 0 && Boolean(workspaces[ticket.no]);
var landed = (ticket, workspaces) => passed(ticket) && !unmerged(ticket, workspaces);
function openWork(tickets, workspaces) {
  const left = tickets.filter((ticket) => !passed(ticket));
  const fix = left.filter((ticket) => asksChanges(ticket));
  const review = left.filter(({ build: build2, checks }) => Object.keys(checks).length === 0 && build2 === "implemented");
  const decide = left.filter((ticket) => ticket.report && !fix.includes(ticket) && !review.includes(ticket));
  const done = new Set(tickets.filter((ticket) => landed(ticket, workspaces)).map(({ no }) => no));
  const build = left.filter(({ report, blockedBy }) => !report && blockedBy.every((no) => done.has(no)));
  return { decide, fix, review, build };
}

// domain/worker-spec.ts
var quoted = (word) => /^[\w./-]+$/.test(word) ? word : `'${word.replaceAll("'", String.raw`'\''`)}'`;
var verdicts = {
  work: ["implemented", "partial", "blocked", "failed"],
  review: ["pass", changesRequested, "inconclusive"]
};
var verdictList = (kind) => verdicts[kind].map(quoted).join(", ");
var isVerdict = (kind, verdict) => verdicts[kind].includes(verdict);
var reportFile = ({ feature, ticket, role, round, attempt }) => `.team/${feature}/reports/${ticket}-${role}-r${String(round)}${attempt > 1 ? `-a${String(attempt)}` : ""}.md`;
function workerSpec(input) {
  const { feature, ticket, role, skill, round, attempt, ticketFile, skillsDir: skillsDir2, teamBin: teamBin2, work, notes = [], followUp } = input;
  const report = reportFile(input);
  const review = work.kind === "review";
  const commit = review ? work.commit ?? "<reviewed sha>" : "<sha>";
  const start = followUp ? `- More work on the same ticket, in the same role. The skill \`${skillsDir2}/${skill}/SKILL.md\` still applies.
- Ticket: \`${ticketFile}\`. Read it again: it may have changed since.` : `- Role: ${role}. Load the skill \`${skillsDir2}/${skill}/SKILL.md\` before you start. Where it differs from this Task, this Task wins.
- Ticket: \`${ticketFile}\`. Read it in full.`;
  return `# Ticket ${ticket}: ${role}, round ${String(round)}

${start}
- Round: ${String(round)}.

## Work

${workText(work)}
${notesText(notes)}
## Report

Write \`${report}\` in this worktree: what you did, the evidence, what is left. Do not commit it.

## Finish

Run this from this worktree, once:

\`\`\`sh
${quoted(teamBin2)} submit --feature ${feature} --ticket ${ticket} --role ${role} --round ${String(round)} --attempt ${String(attempt)} --verdict <verdict> --report ${report} ${review ? `--commit ${commit}` : `[--commit ${commit}]`}
\`\`\`

- \`<verdict>\` is one of: ${verdictList(review ? "review" : "work")}.
- \`--commit\` is ${review ? "the commit you reviewed; a `pass` needs it" : "your last commit; leave it out when you made none"}.
- It reports to the Orchestrator for you: do not send worker_done yourself.
`;
}
var notesText = (notes) => notes.length > 0 ? `
## Orchestrator's decisions

They add to the ticket and win over a review: leave a finding they overrule unfixed, and do not raise it again. A later one wins over an earlier one.

${notes.map((note, index) => `${String(index + 1)}. ${note.trim().replaceAll("\n", "\n   ")}`).join("\n")}
` : "";
var rangeText = (from, to) => from ? `\`${from}..${to}\` (\`git log ${from}..${to}\`, \`git diff ${from}...${to}\`)` : `up to \`${to}\`; where this ticket started was not recorded. Find its first commit in the report and \`git log ${to}\`, and review from there, not the whole branch`;
function workText(work) {
  switch (work.kind) {
    case "ticket": {
      return "Do your role's part of the ticket. Commit code changes on this worktree's branch.";
    }
    case "fix": {
      const answer2 = work.poAnswer && `The PO rejected gate 2. Fix what the answer asks for in this ticket:

${work.poAnswer.replaceAll(/^/gm, "> ")}`;
      const reports = work.reports.map((path) => `\`${path}\``).join(", ");
      const review = reports && `The review asked for changes: ${reports}. Fix what it lists, and answer each finding in your report.`;
      const merge = work.merge && `This ticket's branch conflicts with the feature branch \`${work.merge}\`. First \`git merge ${work.merge}\` in this worktree, resolve the conflicts so both sides' work stays, and commit the merge. It is reviewed again.`;
      return [merge, answer2, review, "Commit on this worktree's branch."].filter(Boolean).join("\n\n");
    }
    case "review": {
      const to = work.commit ?? "HEAD";
      return `Review the ${work.of}'s work; change no code.

- Report: ${work.report ? `\`${work.report}\`` : "none was submitted"}.
- Commit: ${work.commit ? `\`${work.commit}\`` : "none was reported; review `HEAD`"}.
- Range: ${rangeText(work.from, to)}.`;
    }
  }
}

// domain/command.ts
var teamOf = (feature) => (command) => `team ${command} --feature ${quoted(feature)}`;

// domain/plan.ts
var workspaceKey = (workerKey) => `${workerKey}:workspace`;
var startCommitKey = (workerKey) => `${workerKey}:start`;
var integrateKey = (feature, ticket) => `integrate:${feature}:${ticket}`;
var isGitKey = (key) => key.endsWith(":start") || key.startsWith("integrate:");
var plan = (events, options2 = {}) => ({
  ...options2,
  kind: "plan",
  record: typeof events === "function" ? events : () => events
});
var refuse = (message, fix) => ({ kind: "refusal", message, fix });

// domain/integrate.ts
var worktreeOfTicket = ({ workspaces }, delivery, no) => delivery?.worktrees.find(({ path }) => path === workspaces[no]);
function worktreeAhead(state, delivery, no) {
  const worktree = worktreeOfTicket(state, delivery, no);
  return worktree && state.lastTicketIn[worktree.path] === no ? worktree : void 0;
}
function passedCommit({ reports, checkRoles: checkRoles2 }, no) {
  const own = reports.filter(({ ticket }) => ticket === no);
  const build = own.findLast(({ role }) => role === builder);
  const since = own.slice(build ? own.indexOf(build) + 1 : 0).filter(({ role }) => checkRoles2.includes(role));
  const named = new Map(since.map(({ role, commit }) => [role, commit]));
  return [...named.values()].find(Boolean) ?? build?.commit ?? "";
}
var absent = (delivery, no) => Boolean(delivery?.head) && delivery?.tickets[no]?.merged === false;
var conflicting = (delivery, no) => {
  const work = delivery?.tickets[no];
  return absent(delivery, no) && !work?.tree && !work?.error;
};
var dueTickets = (state, delivery) => (state.closed ? [] : state.tickets).filter(
  (ticket) => (unmerged(ticket, state.workspaces) || passed(ticket) && absent(delivery, ticket.no)) && !ticket.lost && !holderOf(state, ticket.no) && state.tickets.every((other) => state.workspaces[other.no] !== state.workspaces[ticket.no] || passed(other))
);
function integratedEvent({ feature, runId, integrations }, no, commit, head) {
  const idemKey = `integrate:${feature}:${no}:${String(integrations.filter(({ ticket }) => ticket === no).length)}`;
  return { type: "ticket.integrated", v: 1, feature, runId, actor: "orchestrator", idemKey, data: { ticket: no, commit, head } };
}
function integration(state, delivery, no) {
  const { branch, head: from, checkedOutAt } = delivery;
  const work = delivery.tickets[no];
  if (!from) {
    return { on: "no-branch", branch };
  }
  if (!work) {
    return { on: "no-commit" };
  }
  const { commit, merged: merged2, tree, error } = work;
  if (error) {
    return { on: "git", error };
  }
  if (merged2) {
    return { effects: [], record: () => integratedEvent(state, no, from, commit) };
  }
  if (!tree) {
    return { on: "conflict" };
  }
  if (checkedOutAt) {
    return { on: "checked-out", branch, at: checkedOutAt };
  }
  const key = integrateKey(state.feature, no);
  return {
    effects: [{ kind: "git.merge", key, branch, from, commit, tree, message: `merge: ticket ${no} into ${branch}` }],
    record: (made) => integratedEvent(state, no, made.get(key) ?? "", commit)
  };
}

// domain/tracker.ts
function createOp(ticket, projectId, file) {
  const args = { projectId, title: `<the title of ${file}>`, description: `<what ${file} says, as Markdown>` };
  return { id: `create:${ticket}`, ticket, tool: "create_task", args, takes: "task" };
}
function commentOp(taskId, { seq, ticket, role, round, verdict, commit }) {
  const text4 = `${role} r${String(round)}: ${verdict}${commit && ` \xB7 commit ${commit.slice(0, 7)}`}`;
  return { id: `comment:${String(seq)}`, ticket, tool: "add_task_comment", args: { taskId, text: text4 } };
}
var finalVerdicts = /* @__PURE__ */ new Set(["pass", changesRequested]);
function doneCommand(feature, { id, takes, tool }, given = {}) {
  const command = teamOf(feature)(`tracker done ${id}`);
  if (takes === "task") {
    return `${command} --task ${given.task === void 0 ? `<the id ${tool} returned>` : quoted(given.task)}`;
  }
  return takes === "hours" ? `${command} --hours ${given.hours ?? "<the hours the PO chose>"}` : command;
}
var hourMs = 36e5;
function agentTime({ work, unreported }) {
  const total = (list) => list.reduce((sum, { ms }) => sum + ms, 0) / hourMs;
  const steps = Object.values(Object.groupBy(work, ({ role, round }) => `${role} ${String(round)}`));
  const split = steps.map((list) => ({ role: list[0].role, round: list[0].round, hours: Math.round(total(list) * 100) / 100 }));
  return { hours: Math.ceil(total(work) * 4) / 4, split, skipped: unreported };
}
function localDate(at) {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}
function worklogOp(taskId, integration2) {
  const { ticket, n, at } = integration2;
  const args = { taskId, workDate: localDate(at), hours: "<the hours the PO chose>" };
  return { id: `worklog:${ticket}:${String(n)}`, ticket, tool: "log_work", args, takes: "hours", agentTime: agentTime(integration2) };
}
function syncedEvent({ feature, runId }, events, op, given = {}) {
  const before = events.filter(({ type, data }) => type === "tracker.synced" && data.op === op).length;
  const idemKey = `tracker:${feature}:${op}${before > 0 ? `:${String(before)}` : ""}`;
  return { type: "tracker.synced", v: 1, feature, runId, actor: "orchestrator", idemKey, data: { op, ...given } };
}
function trackerOps(state, tracker, mainCheckout) {
  if (!tracker) {
    return [];
  }
  const comments = state.submissions.filter(({ ticket, role, verdict }) => Object.hasOwn(state.links, ticket) && state.checkRoles.includes(role) && finalVerdicts.has(verdict)).map((submission) => commentOp(state.links[submission.ticket], submission));
  const planned2 = state.tickets.flatMap(({ no }) => {
    if (!Object.hasOwn(state.links, no)) {
      const path = state.paths[no];
      return tracker.createIn && path ? [createOp(no, tracker.createIn, path.startsWith("/") ? path : `${mainCheckout}/${path}`)] : [];
    }
    const taskId = state.links[no];
    const started = Object.hasOwn(state.workspaces, no) ? "in_progress" : void 0;
    const status3 = state.integrations.some(({ ticket }) => ticket === no) ? "awaiting_review" : started;
    return status3 ? [{ id: `status:${no}:${status3}`, ticket: no, tool: "update_task", args: { taskId, status: status3 } }] : [];
  });
  const worklogs = state.integrations.filter(({ ticket }) => Object.hasOwn(state.links, ticket)).map((one) => worklogOp(state.links[one.ticket], one));
  return [...planned2, ...comments, ...worklogs].filter(({ id }) => !state.synced.includes(id));
}

// usecases/close.ts
var closeBeforeGate2 = {
  id: "close-before-gate2",
  severity: "deny",
  check: ({ state }) => state.gates.gate2 !== "approved" ? {
    message: `the PO has not approved gate2 (it is ${"gate2" in state.gates ? state.gates.gate2 : "not opened"})`,
    fix: `${teamOf(state.feature)("next")} lists what comes before it`
  } : void 0
};
var workerRunning = {
  id: "worker-running",
  severity: "deny",
  check: ({ tasks }) => {
    const running = tasks.filter(({ status: status3 }) => status3 === "dispatched");
    return running.length > 0 ? {
      message: `a worker still has ${running.map(({ id, title }) => `${id} (${title})`).join(", ")}`,
      fix: "end the turn and wait for its team submit; if that worker is gone, stop it in Orca first"
    } : void 0;
  }
};
function unverifiable(state, delivery, no) {
  const work = delivery.tickets[no];
  if (!work) {
    return "no report names the commit that passed";
  }
  return work.error ?? worktreeOfTicket(state, delivery, no)?.error;
}
var ticketNotIntegrated = {
  id: "ticket-not-integrated",
  severity: "deny",
  check: ({ state, delivery }) => {
    if (!delivery) {
      return;
    }
    const unverified = state.tickets.filter((ticket) => passed(ticket)).map(({ no }) => ({ no, why: delivery.head && unverifiable(state, delivery, no) })).find(({ why }) => why);
    if (unverified) {
      return {
        message: `cannot verify that ticket ${unverified.no} is in ${delivery.branch}: ${unverified.why ?? ""}`,
        fix: "repair what it names, or check the branch yourself"
      };
    }
    const missing = state.tickets.find((ticket) => unmerged(ticket, state.workspaces) || passed(ticket) && absent(delivery, ticket.no));
    if (missing) {
      return { message: `ticket ${missing.no} passed but is not in ${delivery.branch}`, fix: teamOf(state.feature)(`integrate --ticket ${missing.no}`) };
    }
    const ahead = state.tickets.filter((ticket) => passed(ticket)).map(({ no }) => ({ no, worktree: worktreeAhead(state, delivery, no) })).find(({ worktree }) => worktree?.head && !worktree.merged);
    return ahead ? {
      message: `the worktree ${ahead.worktree?.path ?? ""} of ticket ${ahead.no} has commits that are not in ${delivery.branch}`,
      fix: `${teamOf(state.feature)(`dispatch builder --ticket ${ahead.no}`)} to have them reviewed and merged`
    } : void 0;
  }
};
var trackerPending = {
  id: "tracker-pending",
  severity: "warn",
  check: ({ state, config, mainCheckout }) => {
    const ops = trackerOps(state, config.tracker, mainCheckout);
    const fix = teamOf(state.feature)("tracker pending");
    return ops.length > 0 ? { message: `tracker ops are pending: ${ops.map(({ id }) => id).join(", ")}`, fix } : void 0;
  }
};
function removalOf(team, worktrees) {
  const present = worktrees.filter(({ head }) => head);
  const current = present.find(({ isCurrent }) => isCurrent);
  if (current) {
    return { message: `team close runs inside a worktree it would remove: ${current.path}`, fix: `run ${team("close")} from the main checkout` };
  }
  const dirty = present.find(({ changes }) => changes.length > 0);
  if (dirty) {
    return {
      message: `the worktree ${dirty.path} has uncommitted changes: ${dirty.changes.join(", ")}`,
      fix: "commit or discard them there, or close without --remove-worktree"
    };
  }
  const kept = worktrees.filter(({ error }) => error).map(({ path }) => `kept ${path}: Git cannot read it`);
  if (present.length === 0) {
    return { effects: [], notes: kept.length > 0 ? kept : ["no ticket worktree to remove"] };
  }
  return {
    effects: present.map(({ path, reports }) => ({ kind: "orca.removeWorktree", path, discardUntracked: reports })),
    notes: [...present.map(({ path }) => `removed ${path}`), ...kept]
  };
}
var close = {
  name: "close",
  policies: [closeBeforeGate2, workerRunning, ticketNotIntegrated, trackerPending],
  readsChanges: true,
  decide: ({ state, delivery }, { removeWorktree }) => {
    const { feature, runId, base } = state;
    if (!delivery) {
      throw new Error("team close: the snapshot has no delivery");
    }
    const { branch, head, worktrees } = delivery;
    if (!head) {
      return refuse(`the feature branch ${branch} does not exist`, `git branch ${branch} ${base}, then ${teamOf(feature)("close")} again`);
    }
    const removal = removeWorktree ? removalOf(teamOf(feature), worktrees) : { effects: [], notes: [] };
    if ("message" in removal) {
      return refuse(removal.message, removal.fix);
    }
    return plan(
      [
        {
          type: "run.closed",
          v: 1,
          feature,
          runId,
          actor: "orchestrator",
          idemKey: `close:${feature}`,
          data: { merged: false, branch, commit: head, worktree_removed: removal.effects.length > 0 }
        }
      ],
      { effects: removal.effects, notes: [`${branch} is at ${head}`, ...removal.notes] }
    );
  }
};

// domain/next.ts
var resolveGate = (gate, team) => `${team(`gate resolve ${gate}`)} --approve --answer "<answer>"${gate === "gate1" ? " --ticket <path/NN-slug.md>[:<blocked-by>,...] (one per ticket)" : ""}, or --reject --answer "<answer>"`;
var askPo = (gate, team) => `wait for the PO, then: ${resolveGate(gate, team)}`;
var openGate1 = (team) => `${team("gate open gate1")} --material <spec>`;
var startRun = (feature) => `team init ${feature} --objective "<text>"`;
var dispatch = (team, role, ticket) => team(`dispatch ${role} --ticket ${ticket}`);
var nothingToDo = "nothing to do; end the turn";
var itemLines = (items) => items.length > 0 ? items.map(({ line }) => `${line}
`).join("") : `${nothingToDo}
`;
var orcaCommand = "orca orchestration";
var readWorker = (dispatchId) => `${orcaCommand} worker-read --dispatch ${dispatchId}`;
function answer(waiting, runId) {
  const { dispatchId } = waiting;
  if (waiting.on === "question") {
    const read2 = `${orcaCommand} inbox --terminal run:${runId} --pending-questions --full`;
    return `asks a question; read: ${read2}, then: ${orcaCommand} reply --id ${waiting.messageId} --run ${runId} --body "<answer>"`;
  }
  const read = readWorker(dispatchId);
  if (waiting.on === "approval" && waiting.prompt) {
    const { id, title, approvable } = waiting.prompt;
    const decide = (command, reason) => `${orcaCommand} ${command} --dispatch ${dispatchId} --prompt ${id} --reason "<${reason}>"`;
    const allow = approvable ? `${decide("approve", "why it is safe")}, or ` : "";
    const otherwise = approvable ? "" : `, or ask the PO to allow it in the worker's chat`;
    return `waits for permission ("${title}"); read: ${read}, then: ${allow}${decide("deny", "what to do instead")}${otherwise}`;
  }
  return `waits on ${waiting.on === "input" ? "a prompt" : "permission"}; read: ${read}, then ask the PO to answer it in the worker's chat`;
}
function waitingItem(waiting, runId) {
  const { dispatchId, ticket, role } = waiting;
  const who = ticket && role ? `${ticket} ${role} (${dispatchId})` : `worker ${dispatchId}`;
  return { kind: "waiting", line: `${who} ${answer(waiting, runId)}`, ...ticket && { ticket }, ...role && { role } };
}
var noSlot = "no agent slot is left";
function slots(state, maxAgents) {
  let free = Math.max(0, maxAgents - state.tasksOut.length);
  const claimed = /* @__PURE__ */ new Set();
  return {
    free: () => free,
    claim: (no) => {
      const worktree = state.workspaces[no] ?? `ticket ${no}`;
      if (holderOf(state, no) || claimed.has(worktree)) {
        return "its worktree is in use";
      }
      if (free === 0) {
        return noSlot;
      }
      free -= 1;
      claimed.add(worktree);
      return;
    }
  };
}
var endedItems = (team, tickets, { claim }) => tickets.flatMap(({ no, lost }) => lost ? [{ no, ...lost }] : []).map(({ no, role, status: status3, dispatchId }) => {
  const busy = claim(no);
  const retry = busy ? `${busy}, start it again later` : `then: ${dispatch(team, role, no)}`;
  const line = `${no} ${role}: worker ended without team submit (${status3}); read: ${readWorker(dispatchId)}, ${retry}`;
  return { kind: "ended", line, ticket: no, role };
});
var integrate = (team, ticket) => team(`integrate --ticket ${ticket}`);
function obstacleLine(team, no, obstacle) {
  switch (obstacle.on) {
    case "checked-out": {
      return `ticket ${no} passed but ${obstacle.branch} is checked out at ${obstacle.at}; switch that worktree to another branch, then: ${integrate(team, no)}`;
    }
    case "no-branch": {
      return `ticket ${no} passed but ${obstacle.branch} does not exist; restore it, then: ${integrate(team, no)}`;
    }
    case "git": {
      return `ticket ${no} passed but Git cannot merge it (${obstacle.error}); repair its history, then: ${integrate(team, no)}`;
    }
    case "no-commit": {
      return `ticket ${no} passed but no report names the commit that passed; ${dispatch(team, "reviewer", no)}`;
    }
  }
}
function mergeItems(team, state, delivery, { claim }) {
  if (!delivery) {
    return [];
  }
  return dueTickets(state, delivery).flatMap(({ no }) => {
    const step = integration(state, delivery, no);
    if (!("on" in step)) {
      return [{ kind: "integrate", line: integrate(team, no), ticket: no }];
    }
    if (step.on !== "conflict") {
      return [{ kind: "integrate", line: obstacleLine(team, no, step), ticket: no }];
    }
    return claim(no) ? [] : [{ kind: "conflict", line: dispatch(team, builder, no), ticket: no, role: builder }];
  });
}
function strayItems(team, state, delivery, { claim }) {
  const merging = new Set(dueTickets(state, delivery).map(({ no }) => no));
  return state.tickets.flatMap((ticket) => {
    const { no } = ticket;
    const work = delivery?.tickets[no];
    const worktree = worktreeOfTicket(state, delivery, no);
    if (worktree?.error) {
      const line2 = `ticket ${no}: Git cannot read its worktree ${worktree.path} (${worktree.error}); repair it`;
      return [{ kind: "judgement", line: line2, ticket: no }];
    }
    if (!work || holderOf(state, no) || ticket.lost) {
      return [];
    }
    if (work.error) {
      const line2 = `ticket ${no}: Git cannot compare it with ${delivery.branch} (${work.error}); repair the history in ${state.workspaces[no]}`;
      return merging.has(no) ? [] : [{ kind: "judgement", line: line2, ticket: no }];
    }
    const ahead = worktreeAhead(state, delivery, no);
    if (!passed(ticket) || !ahead?.head || ahead.merged || ahead.head === work.commit) {
      return [];
    }
    const busy = claim(no);
    const review = busy ? `${busy}, have them reviewed later` : `have them reviewed (${dispatch(team, builder, no)})`;
    const line = `ticket ${no} has commits after the ones that passed, in ${ahead.path}: ${review}, or drop them`;
    return [{ kind: "judgement", line, ticket: no }];
  });
}
var sendsOut = /* @__PURE__ */ new Set(["integrate", "conflict", "fix", "review", "build"]);
function nextSteps(state, config, delivery) {
  const { maxAgents, tracker } = config;
  const team = teamOf(state.feature);
  if (state.runId === "-") {
    return [{ kind: "init", line: startRun(state.feature) }];
  }
  if (state.closed) {
    return [];
  }
  const free = slots(state, maxAgents);
  const fromOrca = [...state.waiting.map((waiting2) => waitingItem(waiting2, state.runId)), ...endedItems(team, state.tickets, free)];
  const waiting = ["gate1", "gate2"].filter((gate) => state.gates[gate] === "open").map((gate) => ({ kind: "gate", line: askPo(gate, team) }));
  const rest = actionable(team, state, free, delivery).filter(({ line }) => waiting.every((gate) => gate.line !== line));
  const allowed = rest.filter(({ kind }) => sendsOut.has(kind) || kind === "judgement" || state.tasksOut.length === 0);
  const owed = trackerOps(state, tracker, "").length > 0 ? [{ kind: "tracker", line: `tracker ops are pending: ${team("tracker pending")}` }] : [];
  return [...fromOrca, ...owed, ...allowed, ...waiting];
}
function actionable(team, state, free, delivery) {
  if (state.gates.gate1 !== "approved") {
    return [gate1Item(team, state)];
  }
  const merges = [...mergeItems(team, state, delivery, free), ...strayItems(team, state, delivery, free)];
  if (state.gates.gate2 === "rejected") {
    const rescope = `re-scope (${openGate1(team)})`;
    const choice = free.free() === 0 ? `${rescope}; ${noSlot}, dispatch fixes later` : `dispatch fixes (${dispatch(team, builder, "<no>")}) or ${rescope}`;
    return [...merges, { kind: "judgement", line: `decide on the PO's answer to gate2 (${team("log")}): ${choice}` }];
  }
  if (!state.tickets.every((ticket) => landed(ticket, state.workspaces))) {
    return [...merges, ...ticketItems(team, state, free, delivery)];
  }
  return dueTickets(state, delivery).length > 0 ? merges : [...merges, gate2Item(team, state)];
}
function gate1Item(team, { gates: gates2 }) {
  if (gates2.gate1 === "open") {
    return { kind: "gate", line: askPo("gate1", team) };
  }
  const open = openGate1(team);
  return { kind: "gate", line: gates2.gate1 === "rejected" ? `revise the spec for the PO's answer (${team("log")}), then: ${open}` : open };
}
function gate2Item(team, { gates: gates2 }) {
  if (gates2.gate2 === "approved") {
    return { kind: "close", line: team("close") };
  }
  return { kind: "gate", line: gates2.gate2 === "open" ? askPo("gate2", team) : `${team("gate open gate2")} --material <delivery notes>` };
}
function ticketItems(team, { tickets, checkRoles: checkRoles2, tasksOut, workspaces }, { claim }, delivery) {
  const work = openWork(tickets, workspaces);
  const startable = work.build.filter(({ no, blockedBy }) => Object.hasOwn(workspaces, no) || !blockedBy.some((other) => absent(delivery, other)));
  const sendOut = (kind, role, list) => (
    // A lost ticket's own item carries its dispatch; one with a worker out takes no second one.
    list.filter(({ lost, taskOut, no }) => !lost && !taskOut && !claim(no)).map(({ no }) => ({ kind, line: dispatch(team, role, no), ticket: no, role }))
  );
  const sent = [...sendOut("fix", builder, work.fix), ...sendOut("review", checkRoles2[0], work.review), ...sendOut("build", builder, startable)];
  const decide = work.decide.filter((ticket) => !ticket.taskOut && !ticket.lost).map((ticket) => judgement(team, ticket, claim(ticket.no)));
  const items = [...decide, ...sent];
  const stuck = `decide: every ticket left is blocked by one that cannot pass; re-scope (${openGate1(team)}) or ask the PO`;
  const moving = tasksOut.length > 0 || tickets.some((ticket) => ticket.lost ?? (unmerged(ticket, workspaces) || absent(delivery, ticket.no)));
  return items.length > 0 || moving ? items : [{ kind: "judgement", line: stuck }];
}
function judgement(team, { no, checks, build, report }, busy) {
  const [role, verdict] = Object.entries(checks).find(([, given]) => given !== "pass") ?? (build ? [builder, build] : [report?.role ?? builder, report?.verdict ?? ""]);
  const others = `re-scope (${openGate1(team)}) or ask the PO`;
  const choice = busy ? `${others}; ${busy}, send back later` : `send back (${dispatch(team, role, no)}), ${others}`;
  const line = `decide on ticket ${no} (${role}: ${verdict}): ${choice}`;
  return { kind: "judgement", line, ticket: no, role, verdict };
}

// domain/pick-alias.ts
var fallbackOrder = ["work", "top", "fast"];
function pickAlias(config, role, flags = {}) {
  const spec = Object.hasOwn(config.roles, role) ? config.roles[role] : void 0;
  if (!spec) {
    return { message: `role "${role}" is unknown`, fix: `use one of: ${names(Object.keys(config.roles))}, or add it under models.roles in .team/config.yaml` };
  }
  if (flags.catalog !== void 0) {
    return Object.hasOwn(config.catalog, flags.catalog) ? { alias: flags.catalog, ...config.catalog[flags.catalog], fallback: false } : { message: `catalog alias "${flags.catalog}" is unknown or disabled`, fix: `--catalog with one of: ${names(Object.keys(config.catalog))}` };
  }
  const asked = tierNames.find((name) => name === flags.tier);
  if (flags.tier !== void 0 && !asked) {
    return { message: `tier "${flags.tier}" is unknown`, fix: `--tier with one of: ${names(tierNames)}` };
  }
  const own = asked ?? spec.tier;
  const tier = [own, ...asked ? [] : fallbackOrder].find((name) => config.tiers[name].length > 0);
  if (!tier) {
    return asked ? { message: `tier "${asked}" has no enabled catalog alias`, fix: `add one to models.tiers.${asked} in .team/config.yaml, or leave out --tier` } : { message: "no tier has an enabled catalog alias", fix: `add one to models.tiers.${own} in .team/config.yaml, or pass --catalog` };
  }
  const aliases = config.tiers[tier];
  const alias = spec.prefer?.find((name) => aliases.includes(name)) ?? aliases[0];
  return { alias, ...config.catalog[alias], tier, fallback: tier !== own };
}
var names = (list) => list.join(", ") || "(none)";

// usecases/dispatch.ts
var implemented = "implemented";
var taskIdField = "orca_task_id";
var ticketOf = (state, input) => state.tickets.find(({ no }) => no === ticketNo(input.ticket));
var oneTaskPerTicket = {
  id: "one-task-per-ticket",
  severity: "deny",
  check: ({ state }, input) => {
    const no = ticketNo(input.ticket);
    const out = holderOf(state, no);
    const where = out?.ticket === no ? "the ticket's worktree" : `${out?.workspace ?? ""}, where ticket ${no} works too,`;
    return out ? {
      message: `a worker still has ${out.id} (ticket ${out.ticket}, ${out.role}); two workers in ${where} corrupt it`,
      fix: "end the turn and wait for its team submit; if that worker is gone, stop it in Orca first"
    } : void 0;
  }
};
var maxConcurrentAgents = {
  id: "max-concurrent-agents",
  severity: "deny",
  check: ({ state, config }) => {
    const out = state.tasksOut.length;
    return out >= config.maxAgents ? {
      message: `workers out: ${String(out)}, the limit is ${String(config.maxAgents)} (flow.max_concurrent_agents)`,
      fix: "end the turn and wait for a team submit"
    } : void 0;
  }
};
var ticketBlocked = {
  id: "ticket-blocked",
  severity: "deny",
  check: ({ state, delivery }, input) => {
    const ticket = ticketOf(state, input);
    if (!ticket || state.workspaces[ticket.no]) {
      return;
    }
    const done = new Set(state.tickets.filter((known) => landed(known, state.workspaces) && !absent(delivery, known.no)).map(({ no }) => no));
    const waitsFor = ticket.blockedBy.filter((no) => !done.has(no));
    return waitsFor.length > 0 ? {
      message: `ticket ${ticket.no} is blocked by tickets that have not passed and merged: ${waitsFor.join(", ")}`,
      fix: `finish those first (${teamOf(state.feature)("next")} lists what to do)`
    } : void 0;
  }
};
var reviewWithoutBuild = {
  id: "review-without-build",
  severity: "warn",
  check: ({ state, config }, input) => {
    const reviewed = reviewedRole(config, input.role);
    const ticket = ticketOf(state, input);
    if (reviewed === void 0 || !ticket) {
      return;
    }
    const judged = Object.hasOwn(ticket.checks, input.role);
    const built = reviewed === builder ? ticket.build === implemented : ticket.report?.role === reviewed && ticket.report.verdict === implemented;
    const fresh = judged ? ticket.checks[input.role] === "inconclusive" : built || allPass(ticket.checks);
    if (fresh && !asksChanges(ticket)) {
      return;
    }
    const latest = ticket.report ? `the latest report is ${ticket.report.role}: ${ticket.report.verdict}` : "nothing was reported";
    return {
      message: `ticket ${ticket.no} has no new ${reviewed} work to review: ${latest}`,
      fix: `${teamOf(state.feature)(`dispatch ${reviewed} --ticket ${ticket.no}`)} first`
    };
  }
};
var maxLabel = 40;
var label = (slug) => {
  if (slug.length <= maxLabel) {
    return slug;
  }
  const dash = slug.lastIndexOf("-", maxLabel);
  return `${slug.slice(0, dash > 0 ? dash : maxLabel)}\u2026`;
};
var planOf = (events) => events.findLast(({ type }) => type === "tickets.planned")?.data.tickets ?? [];
var dispatchesOf = (events, no) => events.filter((event) => event.type === dispatchedType && ticketNo(field(event, "ticket")) === no);
var notesOf = (events, no) => dispatchesOf(events, no).map((event) => field(event, "note"));
function settledChecks({ reports, checkRoles: checkRoles2 }, no) {
  let build = /* @__PURE__ */ new Map();
  let settled = build;
  for (const report of reports.filter(({ ticket }) => ticket === no)) {
    if (report.role === builder) {
      build = /* @__PURE__ */ new Map();
    } else if (checkRoles2.includes(report.role) && (report.verdict === "pass" || report.verdict === changesRequested)) {
      build.set(report.role, report);
      settled = build;
    }
  }
  return [...settled.values()];
}
function rejectionOf(events) {
  const last = events.findLast((event) => event.type === "tickets.planned" || event.type === "gate.resolved" && field(event, "gate") === "gate2");
  return last?.type === "gate.resolved" && last.data.approved === false ? field(last, "answer") : void 0;
}
function reviewOf(snapshot, reviewed, no) {
  const built = snapshot.state.reports.findLast((report) => report.ticket === no && report.role === reviewed);
  const earlier = dispatchesOf(snapshot.events, no);
  const start = earlier.length > 0 ? earlier.map((event) => field(event, "start_commit")).find(Boolean) : snapshot.state.branch;
  const work = snapshot.delivery?.tickets[no];
  const from = start && work?.base && work.base !== work.commit ? work.base : start;
  return {
    kind: "review",
    of: reviewed,
    ...from && { from },
    ...built?.path && { report: built.path },
    ...built?.commit && { commit: built.commit }
  };
}
function workOf(snapshot, role, no) {
  const reviewed = reviewedRole(snapshot.config, role);
  if (reviewed !== void 0) {
    return reviewOf(snapshot, reviewed, no);
  }
  const asked = settledChecks(snapshot.state, no).filter(({ verdict }) => verdict === changesRequested).map(({ path }) => path);
  const reviews = role === builder ? asked : [];
  const poAnswer = role === builder ? rejectionOf(snapshot.events) : void 0;
  const merge = role === builder && conflicting(snapshot.delivery, no) ? snapshot.state.branch : void 0;
  return reviews.length > 0 || poAnswer || merge ? { kind: "fix", reports: reviews, ...poAnswer && { poAnswer }, ...merge && { merge } } : { kind: "ticket" };
}
var worktreesUsed = (events) => [
  ...new Set(
    events.filter(({ type }) => type === dispatchedType).map((event) => field(event, "workspace")).filter(Boolean).toReversed()
  )
];
function freeWorktree({ state, events, delivery }) {
  const free = (worktree) => worktree?.head !== void 0 && worktree.error === void 0 && worktree.merged && worktree.changes.length === 0 && !worktree.isCurrent && !state.tasksOut.some(({ workspace }) => workspace === worktree.path) && state.tickets.filter(({ no }) => state.workspaces[no] === worktree.path).every((ticket) => landed(ticket, state.workspaces) && !absent(delivery, ticket.no));
  return worktreesUsed(events).map((path) => delivery?.worktrees.find((worktree) => worktree.path === path)).find(free);
}
function sessionToFollow({ state, events }, input, alias, workspace) {
  const last = events.findLast((event) => event.type === dispatchedType && field(event, "role") === input.role && field(event, "workspace") === workspace);
  const dispatchId = last && field(last, "dispatch_id");
  if (input.fresh || !last || !dispatchId || !workspace || field(last, "catalog") !== alias) {
    return void 0;
  }
  const out = state.tasksOut.some(({ id }) => id === field(last, taskIdField));
  return out ? void 0 : { dispatchId, workspace, sameTicket: ticketNo(field(last, "ticket")) === ticketNo(input.ticket) };
}
var heldBy = (state, path) => {
  const held = state.tickets.filter(({ no }) => state.workspaces[no] === path).map(({ no }) => no);
  return held.length > 0 ? `ticket ${held.join(", ")}` : "earlier work";
};
function pickNote(config, role, { alias, tier, fallback }) {
  const why = tier ? `tier ${tier}` : "--catalog";
  return `${role} on ${alias} (${why}${fallback ? `, fallback from ${config.roles[role].tier}` : ""})`;
}
var absolute = (root, path) => path.startsWith("/") ? path : `${root}/${path.replace(/^(?:\.\/)+/, "")}`;
function notPlanned(team, planned2, no) {
  const known = planned2.map((one) => ticketNo(one.no)).join(", ");
  return refuse(
    `ticket ${no} is not in the plan`,
    known ? `--ticket with one of: ${known}; or re-scope: ${team("gate open gate1")} --material <spec>` : `approve a plan first: ${team("next")} lists what to do`
  );
}
var dispatch2 = {
  name: "dispatch",
  // Whether an earlier ticket's worktree is clean enough to go on in.
  readsChanges: true,
  policies: [oneTaskPerTicket, maxConcurrentAgents, ticketBlocked, reviewWithoutBuild],
  decide: (snapshot, input) => {
    const { state, events, config, mainCheckout, skillsDir: skillsDir2, teamBin: teamBin2 } = snapshot;
    const { feature, runId } = state;
    const { role } = input;
    const team = teamOf(feature);
    const no = ticketNo(input.ticket);
    const planned2 = planOf(events);
    const ticket = planned2.find((known) => ticketNo(known.no) === no);
    if (!ticket) {
      return notPlanned(team, planned2, no);
    }
    const { note } = input;
    if (note !== void 0 && !note.trim()) {
      return refuse("--note is empty", '--note "<what you decided>"');
    }
    const picked = pickAlias(config, role, input);
    if ("message" in picked) {
      return refuse(picked.message, picked.fix);
    }
    const round = ticketOf(state, input)?.round ?? 1;
    const attempt = 1 + dispatchesOf(events, no).filter((event) => field(event, "role") === role && event.data.round === round).length;
    const key = `task:${feature}:${no}:${role}:${String(round)}:${String(attempt)}`;
    const workerKey = `worker:${key}`;
    const { alias, agent, model, effort, tier, fallback } = picked;
    const startKey = startCommitKey(workerKey);
    const own = state.workspaces[no];
    const lane = own ? void 0 : freeWorktree(snapshot);
    const path = lane?.path ?? own;
    const worktree = path ? { path } : { newChild: `${feature}-${no}`, baseKey: startKey };
    const follow = sessionToFollow(snapshot, input, alias, path);
    const title = `${no} ${role} r${String(round)}: ${label(ticket.slug)}`;
    const spec = workerSpec({
      feature,
      ticket: no,
      role,
      skill: config.roles[role].skill,
      round,
      attempt,
      ticketFile: absolute(mainCheckout, ticket.path),
      skillsDir: skillsDir2,
      teamBin: teamBin2,
      work: workOf(snapshot, role, no),
      notes: [...notesOf(events, no), note ?? ""].filter(Boolean),
      followUp: follow?.sameTicket
    });
    const startEffects = own ? [] : [
      { kind: "git.readCommit", key: startKey, branch: state.branch },
      ...lane ? [{ kind: "git.fastForward", path: lane.path, commitKey: startKey }] : []
    ];
    const launchEffects = follow ? [
      {
        kind: "orca.followUp",
        key: workerKey,
        taskKey: key,
        dispatchId: follow.dispatchId,
        workspace: follow.workspace,
        subject: title,
        spec,
        fresh: `${team(`dispatch ${role} --ticket ${no}`)} --fresh`
      }
    ] : [
      { kind: "orca.createTask", key, title, spec },
      { kind: "orca.startWorker", key: workerKey, taskKey: key, launch: { worktree, agent, ...model && { model }, ...effort && { effort } } }
    ];
    return plan(
      (made) => [
        {
          type: dispatchedType,
          v: 1,
          feature,
          runId,
          actor: "orchestrator",
          idemKey: key,
          data: {
            ticket: no,
            role,
            round,
            attempt,
            [taskIdField]: made.get(key),
            dispatch_id: made.get(workerKey),
            catalog: alias,
            // What it was launched with: the alias may name something else by the time the worker reports.
            agent,
            ...model && { model },
            ...tier && { tier },
            ...fallback && { fallback },
            workspace: made.get(workspaceKey(workerKey)),
            ...made.has(startKey) && { start_commit: made.get(startKey) },
            ...note && { note },
            ...follow && { follow_up_of: follow.dispatchId }
          }
        }
      ],
      {
        effects: [...startEffects, ...launchEffects],
        notes: [
          pickNote(config, role, picked),
          ...lane ? [`in ${lane.path}, where ${heldBy(state, lane.path)} finished, moved to ${state.branch}`] : [],
          ...follow ? [`in the session of ${follow.dispatchId}, the last ${role} there (--fresh for a new worker)`] : []
        ]
      }
    );
  }
};

// usecases/gate-open.ts
var gates = /* @__PURE__ */ new Set(["gate1", "gate2"]);
var notOpenAlready = {
  id: "gate-open-once",
  severity: "warn",
  check: ({ state }, { gate }) => state.gates[gate] === "open" ? { message: `${gate} is already open`, fix: resolveGate(gate, teamOf(state.feature)) } : void 0
};
var gateOpen = {
  name: "gate open",
  policies: [notOpenAlready],
  decide: ({ state }, { gate, material }) => gates.has(gate) ? plan([
    {
      type: "gate.opened",
      v: 1,
      feature: state.feature,
      runId: state.runId,
      actor: "orchestrator",
      data: { gate, material }
    }
  ]) : refuse(`no gate ${gate}`, `${teamOf(state.feature)("gate open <gate1 or gate2>")} --material <path>`)
};

// domain/slug.ts
var isSlug = (text4) => /^[a-z0-9][a-z0-9-]*$/.test(text4);

// usecases/init.ts
var maxObjective = 72;
var shortTitle = `a one-line title of at most ${String(maxObjective)} characters; the request itself goes in the spec`;
var init = {
  name: "init",
  policies: [],
  startsRun: true,
  decide: ({ state, worktree, config }, input) => {
    if (!isSlug(input.feature)) {
      return refuse(`feature "${input.feature}" is not a slug`, 'lowercase letters, digits and dashes: team init csv-export --objective "<text>"');
    }
    if (/[\r\n]/.test(input.objective)) {
      return refuse("--objective is not one line", shortTitle);
    }
    if (input.objective.length > maxObjective) {
      return refuse(`--objective has ${String(input.objective.length)} characters`, shortTitle);
    }
    if (state.runId !== "-") {
      return plan([]);
    }
    const branch = input.branch ?? `feat/${input.feature}`;
    const base = input.base ?? config.base;
    return plan(
      (made) => [
        {
          type: "run.started",
          v: 1,
          feature: input.feature,
          runId: made.get("run") ?? "-",
          actor: "orchestrator",
          idemKey: `run:${input.feature}`,
          data: { objective: input.objective, branch, worktree, base }
        }
      ],
      {
        effects: [
          { kind: "git.ensureBranch", key: `branch:${branch}`, branch, base },
          { kind: "orca.createRun", key: "run", objective: input.objective }
        ]
      }
    );
  }
};

// usecases/inbox-list.ts
var inboxList = (items) => items.filter(({ state }) => state !== "declined");
var inboxLines = (items) => items.length === 0 ? "inbox is empty\n" : items.map(
  ({ key, count: count2, state, feature, problem, proposal, sources }) => `${key} (${String(count2)}) ${state}${feature ? `: ${feature}` : ""}
  problem: ${problem}
  proposal: ${proposal}
  from: ${[...new Set(sources.map((source) => `${source.project} (${source.feature}, ${source.run_id})`))].join(", ")}
`
).join("");

// domain/inbox.ts
var inboxFeature = "@inbox";
var isFeedback = (event) => event.type === "feedback.received" || event.type === "retro.finding" && field(event, "scope") === "team";
function inboxItems(events, closed, teamHome2) {
  const triaged = new Map(events.filter(({ type }) => type === "feedback.triaged").map((event) => [field(event, "key"), field(event, "feature")]));
  const groups = Map.groupBy(events.filter(isFeedback), (event) => field(event, "key"));
  return [...groups].map(([key, of]) => {
    const latest = of.at(-1);
    const feature = triaged.get(key);
    return {
      key,
      count: of.length,
      ...stateOf(feature, closed),
      sources: of.map(
        (event) => event.type === "feedback.received" ? event.data.source : { project: teamHome2, feature: event.feature, run_id: event.runId }
      ),
      problem: field(latest, "problem"),
      proposal: field(latest, "proposal")
    };
  }).toSorted((a, b) => b.count - a.count || a.key.localeCompare(b.key, "en"));
}
function stateOf(feature, closed) {
  if (feature === void 0) {
    return { state: "open" };
  }
  if (feature === "") {
    return { state: "declined" };
  }
  return { state: closed.has(feature) ? "handled" : "triaged", feature };
}

// usecases/inbox-triage.ts
function inboxTriage(items, { key, feature, decline, because }) {
  if (!items.some((item) => item.key === key)) {
    return refuse(`no feedback "${key}"`, "team inbox lists the keys");
  }
  if (decline === (feature !== void 0)) {
    return refuse("give either --feature or --decline", `team inbox triage ${key} --feature <f>, or --decline --because "<why>"`);
  }
  if (feature !== void 0 && !isSlug(feature)) {
    return refuse(`feature "${feature}" is not a slug`, `lowercase letters, digits and dashes: team inbox triage ${key} --feature csv-export`);
  }
  if (decline && !because?.trim()) {
    return refuse("--decline needs --because", `team inbox triage ${key} --decline --because "<why>"`);
  }
  if (!decline && because !== void 0) {
    return refuse("--because goes with --decline", `team inbox triage ${key} --feature ${feature ?? "<f>"}`);
  }
  const data = decline ? { key, because } : { key, feature };
  return plan([{ type: "feedback.triaged", v: 1, feature: inboxFeature, runId: "-", actor: "orchestrator", data }]);
}

// usecases/integrate.ts
function refusal(team, no, obstacle) {
  switch (obstacle.on) {
    case "conflict": {
      return refuse(`ticket ${no} conflicts with the feature branch; nothing was merged`, team(`dispatch builder --ticket ${no}`));
    }
    case "git": {
      return refuse(`Git cannot merge ticket ${no}: ${obstacle.error}`, `repair its history, or ${team(`dispatch builder --ticket ${no}`)}`);
    }
    case "no-commit": {
      return refuse(`no report of ticket ${no} names the commit that passed`, team(`dispatch reviewer --ticket ${no}`));
    }
    case "no-branch": {
      return refuse(`the feature branch ${obstacle.branch} does not exist`, `restore it, then ${team(`integrate --ticket ${no}`)}`);
    }
    case "checked-out": {
      return refuse(
        `${obstacle.branch} is checked out at ${obstacle.at}`,
        `switch that worktree to another branch (git -C '${obstacle.at}' switch --detach), then ${team(`integrate --ticket ${no}`)}`
      );
    }
  }
}
var integrate2 = {
  name: "integrate",
  policies: [],
  decide: ({ state, delivery }, input) => {
    const no = ticketNo(input.ticket);
    const team = teamOf(state.feature);
    const ticket = state.tickets.find((known) => known.no === no);
    if (ticket?.integrated !== void 0 && !absent(delivery, no)) {
      return plan([]);
    }
    if (!delivery || !ticket || !dueTickets(state, delivery).includes(ticket)) {
      return refuse(`ticket ${no} is not waiting to be merged: it has not passed, or a worker is still on it`, `${team("next")} lists what to do`);
    }
    const step = integration(state, delivery, no);
    return "on" in step ? refusal(team, no, step) : plan((made) => [step.record(made)], { effects: step.effects });
  }
};

// usecases/log.ts
var log = ({ events }) => events;
var logLine = (event) => [`#${String(event.seq)}`, event.at.slice(0, 19), event.type, event.actor, JSON.stringify(event.data)].join("  ");

// usecases/retro-add.ts
var scopes = /* @__PURE__ */ new Set(["team", "project"]);
var retroAdd = {
  name: "retro add",
  takesClosedRun: true,
  policies: [],
  decide: ({ state, mainCheckout, teamHome: teamHome2 }, { scope, key, problem, evidence, proposal }) => {
    if (!scopes.has(scope)) {
      return refuse(`no scope "${scope}"`, "--scope team or --scope project");
    }
    if (!isSlug(key)) {
      return refuse(`key "${key}" is not a slug`, "lowercase letters, digits and dashes: --key slow-gate");
    }
    const empty = Object.entries({ problem, evidence, proposal }).find(([, text4]) => !text4.trim());
    if (empty) {
      return refuse(`--${empty[0]} is empty`, `--${empty[0]} "<text>"`);
    }
    const data = { scope, key, problem, evidence, proposal };
    const after = [];
    if (scope === "team" && mainCheckout !== teamHome2) {
      const feedback = { key, problem, evidence, proposal, source: { project: mainCheckout, feature: state.feature, run_id: state.runId } };
      const event = { type: "feedback.received", v: 1, feature: inboxFeature, runId: "-", actor: "orchestrator", data: feedback };
      after.push({ kind: "inbox.receive", event: { ...event, idemKey: `feedback:${JSON.stringify(feedback)}` } });
    }
    const events = [
      {
        type: "retro.finding",
        v: 1,
        feature: state.feature,
        runId: state.runId,
        actor: "orchestrator",
        // The same finding again is a rerun; another wording of the same key is one more occurrence.
        idemKey: `retro:${state.feature}:${JSON.stringify(data)}`,
        data
      }
    ];
    return plan(events, { after });
  }
};

// usecases/retro-list.ts
function retroList(events) {
  const found2 = events.filter(({ type }) => type === "retro.finding").toSorted((a, b) => a.seq - b.seq);
  const groups = Map.groupBy(found2, (event) => field(event, "key"));
  return [...groups].map(([key, of]) => ({
    key,
    count: of.length,
    findings: of.map((event) => ({
      seq: event.seq,
      at: event.at,
      feature: event.feature,
      scope: field(event, "scope"),
      problem: field(event, "problem"),
      evidence: field(event, "evidence"),
      proposal: field(event, "proposal")
    }))
  })).toSorted((a, b) => b.count - a.count || a.key.localeCompare(b.key, "en"));
}
var findingLines = (groups) => groups.length === 0 ? "no findings\n" : groups.map(
  ({ key, count: count2, findings }) => `${key} (${String(count2)})
` + findings.map(
    ({ feature, scope, problem, evidence, proposal }) => `  ${feature} [${scope}] ${problem}
    evidence: ${evidence}
    proposal: ${proposal}
`
  ).join("")
).join("");

// usecases/next.ts
var next = ({ state, config, delivery }) => nextSteps(state, config, delivery);

// usecases/status.ts
var status2 = ({ state, tasks, config, delivery }) => ({
  feature: state.feature,
  runId: state.runId,
  stage: state.stage,
  gates: state.gates,
  tasks: tasks.map(({ id, title, status: taskStatus }) => ({ id, title, status: taskStatus })),
  next: nextSteps(state, config, delivery)
});

// usecases/tracker-done.ts
var loggable = (hours) => hours > 0 && hours <= 24 && Math.round(hours * 100) / 100 === hours;
function flagError({ id, takes }, { task, hours }) {
  if (takes === "task" && !task?.trim()) {
    return `${id} needs the id of the task it made`;
  }
  if (takes !== "task" && task !== void 0) {
    return `${id} takes no --task`;
  }
  if (takes !== "hours") {
    return hours === void 0 ? void 0 : `${id} takes no --hours`;
  }
  if (hours === void 0) {
    return `${id} needs the hours to log`;
  }
  return loggable(hours) ? void 0 : `--hours ${String(hours)} is not in (0, 24] with at most 2 decimals`;
}
var trackerDone = {
  name: "tracker done",
  takesClosedRun: true,
  policies: [],
  decide: ({ state, events, config, mainCheckout }, input) => {
    const { op, task, hours } = input;
    const ops = trackerOps(state, config.tracker, mainCheckout);
    const found2 = ops.find(({ id }) => id === op);
    if (!found2) {
      const pending = ops.map(({ id }) => id).join(", ");
      return refuse(`${op} is not pending`, pending ? `pending: ${pending}` : `nothing is pending: ${teamOf(state.feature)("tracker pending")}`);
    }
    const wrong = flagError(found2, input);
    if (wrong) {
      const kept = { ...task?.trim() && { task }, ...hours !== void 0 && loggable(hours) && { hours: String(hours) } };
      return refuse(wrong, doneCommand(state.feature, found2, kept));
    }
    return plan([syncedEvent(state, events, op, { ...task && { task_id: task }, ...hours !== void 0 && { hours } })]);
  }
};

// usecases/tracker-link.ts
var trackerLink = {
  name: "tracker link",
  takesClosedRun: true,
  policies: [],
  decide: ({ state, events }, { ticket, task }) => {
    const no = ticketNo(ticket);
    if (!state.tickets.some((known) => known.no === no)) {
      const planned2 = state.tickets.map((known) => known.no).join(", ");
      return refuse(`ticket ${no} is not in the plan`, planned2 ? `link one of: ${planned2}` : "approve gate1 with its --ticket flags first");
    }
    if (!task.trim()) {
      return refuse("the task id is empty", teamOf(state.feature)(`tracker link ${no} <taskId>`));
    }
    if (state.links[no] === task) {
      return plan([]);
    }
    return plan([syncedEvent(state, events, `link:${no}`, { task_id: task })]);
  }
};

// usecases/tracker-pending.ts
var trackerPending2 = ({ state, config, mainCheckout }) => trackerOps(state, config.tracker, mainCheckout).map((found2) => {
  const { id, ticket, tool, args, agentTime: agentTime2 } = found2;
  return { op: id, ticket, tool, args, ...agentTime2 && { agentTime: agentTime2 }, done: doneCommand(state.feature, found2) };
});
function timeLine({ hours, split, skipped }) {
  const steps = split.map((step) => `${step.role} r${String(step.round)} ${String(step.hours)}`).join(", ");
  const left = skipped > 0 ? `; ${String(skipped)} dispatch${skipped > 1 ? "es" : ""} without a report not counted` : "";
  return `  agent time ${String(hours)} h${steps && `: ${steps}`}${left}
`;
}
var pendingLines = (ops) => ops.length > 0 ? ops.map(({ op, tool, args, agentTime: agentTime2, done }) => `${op}
${agentTime2 ? timeLine(agentTime2) : ""}  ${tool} ${JSON.stringify(args)}
  then: ${done}
`).join("") : "no tracker op is pending\n";

// shell/gate-resolve.ts
import { resolve as resolve2 } from "node:path";

// usecases/gate-resolve.ts
var ticketFlag = /^(?<path>(?:.*\/)?(?<no>\d{2})-(?<slug>[a-z0-9][a-z0-9-]*)\.md)(?::(?<blockers>.*))?$/;
function readTickets(flags) {
  const tickets = [];
  for (const { flag: flag3, file } of flags) {
    const { path, no, slug, blockers } = ticketFlag.exec(flag3)?.groups ?? {};
    if (!path) {
      return {
        message: `--ticket "${flag3}" does not name a NN-slug.md file`,
        fix: "--ticket <path>/02-ui.md, or <path>/02-ui.md:01 when it waits for ticket 01"
      };
    }
    const same = tickets.find((ticket) => ticket.no === Number(no));
    if (same) {
      return { message: `ticket ${no} is given twice: ${same.path} and ${file}`, fix: "give each ticket its own number and one --ticket" };
    }
    const blocked_by = blockers?.split(",").map((blocker) => /^\d+$/.test(blocker) ? Number(blocker) : Number.NaN) ?? [];
    tickets.push({ no: Number(no), slug, path: file, blocked_by });
  }
  const numbers = new Set(tickets.map(({ no }) => no));
  const stray = tickets.find(({ blocked_by }) => blocked_by.some((no) => !numbers.has(no)));
  return stray ? {
    message: `ticket ${ticketNo(stray.no)} is blocked by a ticket that is not in the plan`,
    fix: `after the colon of ${stray.path}, use numbers from: ${[...numbers].map(ticketNo).join(", ")}; or add the missing --ticket`
  } : tickets;
}
var isProblem = (read) => "message" in read;
var dropsTicketInFlight = {
  id: "plan-drops-ticket-in-flight",
  severity: "warn",
  check: ({ state }, { gate, approve, tickets }) => {
    const read = readTickets(tickets);
    if (gate !== "gate1" || !approve || isProblem(read)) {
      return;
    }
    const kept = new Set(read.map(({ no }) => ticketNo(no)));
    const removed = new Set(state.tickets.map(({ no }) => no).filter((no) => !kept.has(no)));
    const dropped = state.tasksOut.filter(({ ticket }) => removed.has(ticket));
    return dropped.length > 0 ? {
      message: `the new plan drops a ticket a worker still has: ${dropped.map(({ ticket, role, id }) => `${ticket} (${role} ${id})`).join(", ")}`,
      fix: "keep it in the plan with its --ticket, or stop its worker"
    } : void 0;
  }
};
function flagProblem({ gate, approve, reject, tickets }) {
  if (approve === reject) {
    return { message: approve ? "--approve and --reject exclude each other" : "the PO's decision is missing", fix: "pass one of --approve or --reject" };
  }
  const plans = gate === "gate1" && approve;
  if (plans && tickets.length === 0) {
    return { message: "approving gate1 needs the tickets of the plan", fix: "add --ticket <path>/NN-slug.md[:<blocked-by>,...] for each ticket" };
  }
  return !plans && tickets.length > 0 ? { message: `--ticket does not go with ${reject ? "a rejection" : gate}`, fix: "leave out --ticket; only gate1 --approve records tickets" } : void 0;
}
var stored = (mainCheckout, file) => file.startsWith(`${mainCheckout}/`) ? file.slice(mainCheckout.length + 1) : file;
var gateResolve = {
  name: "gate resolve",
  policies: [dropsTicketInFlight],
  decide: ({ state, events, mainCheckout }, input) => {
    const { gate, approve, answer: answer2 } = input;
    const opened = events.findLast((event) => event.type === "gate.opened" && field(event, "gate") === gate);
    if (state.gates[gate] !== "open" || !opened) {
      return refuse(`${gate} is not open`, `open it first: ${teamOf(state.feature)("gate open <gate1 or gate2>")} --material <path>`);
    }
    const tickets = readTickets(input.tickets);
    const problem = flagProblem(input) ?? (isProblem(tickets) ? tickets : void 0);
    if (problem) {
      return refuse(problem.message, problem.fix);
    }
    const missing = input.tickets.find(({ exists }) => !exists);
    if (missing) {
      return refuse(`no ticket file at ${missing.file}`, "correct --ticket; a relative path starts at the current directory");
    }
    const base = { v: 1, feature: state.feature, runId: state.runId };
    const resolved = { ...base, type: "gate.resolved", actor: "po", data: { gate, answer: answer2, approved: approve } };
    const planned2 = {
      ...base,
      type: "tickets.planned",
      actor: "orchestrator",
      idemKey: `tickets:${state.feature}:${String(opened.seq)}`,
      data: { tickets: isProblem(tickets) ? [] : tickets.map((ticket) => ({ ...ticket, path: stored(mainCheckout, ticket.path) })) }
    };
    return plan(gate === "gate1" && approve ? [resolved, planned2] : [resolved]);
  }
};

// domain/policy.ts
function evaluate(policies, snapshot, input, overrides) {
  const warnings = [];
  const overridden = [];
  for (const policy of policies) {
    const severity = snapshot.config.policies[policy.id] ?? policy.severity;
    const found2 = severity === "off" ? void 0 : policy.check(snapshot, input);
    if (!found2) {
      continue;
    }
    const warning = { policy: policy.id, ...found2 };
    if (severity === "deny" && !overrides.has(policy.id)) {
      return { warnings, denied: warning, overridden };
    }
    if (severity === "deny") {
      overridden.push(policy.id);
    }
    warnings.push(warning);
  }
  return { warnings, overridden };
}

// domain/reconcile.ts
var endedTasks = /* @__PURE__ */ new Set(["completed", "failed", "blocked"]);
var endedWorkers = /* @__PURE__ */ new Set(["succeeded", "failed", "stopped", "abandoned"]);
function endOf(taskId, { tasks, workers }) {
  const task = tasks.find(({ id }) => id === taskId);
  const own = workers.filter((worker2) => worker2.taskId === taskId);
  const worker = own.at(0);
  if (task && endedTasks.has(task.status)) {
    return { status: task.status, worker };
  }
  return worker && own.every(({ state }) => endedWorkers.has(state)) ? { status: worker.state, worker } : void 0;
}
function reconcileTicket(ticket, events, view) {
  const { taskOut, ...rest } = ticket;
  const end = taskOut && endOf(taskOut.id, view);
  if (!end) {
    return ticket;
  }
  const dispatched2 = events.findLast((event) => event.type === dispatchedType && field(event, "orca_task_id") === taskOut.id);
  const dispatchId = end.worker?.dispatchId ?? (dispatched2 ? field(dispatched2, "dispatch_id") : "");
  return { ...rest, lost: { role: taskOut.role, status: end.status, dispatchId } };
}
function workerOf(events, dispatchId) {
  const event = events.findLast((known) => known.type === dispatchedType && field(known, "dispatch_id") === dispatchId);
  return event ? { ticket: ticketNo(field(event, "ticket")), role: field(event, "role") } : {};
}
function waitingOf(events, { workers, questions, prompts }) {
  const asked = questions.map(({ id, dispatchId }) => ({ on: "question", messageId: id, dispatchId, ...workerOf(events, dispatchId) }));
  const prompted = workers.flatMap(({ dispatchId, state, attention }) => {
    if (endedWorkers.has(state)) {
      return [];
    }
    const who = { dispatchId, ...workerOf(events, dispatchId) };
    const open = prompts.filter((known) => known.dispatchId === dispatchId).map(({ id, title, approvable }) => ({ on: "approval", ...who, prompt: { id, title, approvable } }));
    const flagged = open.length === 0 && attention.includes("approval") ? [{ on: "approval", ...who }] : [];
    return [...open, ...flagged, ...attention.includes("input") ? [{ on: "input", ...who }] : []];
  });
  return [...asked, ...prompted];
}
function reconcile(state, events, view) {
  const tickets = state.tickets.map((ticket) => reconcileTicket(ticket, events, view));
  const tasksOut = state.tasksOut.filter(({ id }) => !endOf(id, view));
  const next2 = { ...state, tickets, tasksOut, waiting: waitingOf(events, view) };
  return { ...next2, stage: stageOf(next2) };
}

// domain/event-data.ts
var required = {
  "run.started": { objective: "string", branch: "string", worktree: "string", base: "string" },
  "tickets.planned": { tickets: "array" },
  "gate.opened": { gate: "string", material: "string" },
  "gate.resolved": { gate: "string", answer: "string", approved: "boolean" },
  "task.dispatched": {
    ticket: "string",
    role: "string",
    round: "number",
    attempt: "number",
    orca_task_id: "string",
    dispatch_id: "string",
    catalog: "string",
    workspace: "string"
  },
  "report.submitted": { orca_task_id: "string", verdict: "string", report_path: "string" },
  "ticket.integrated": { ticket: "string", commit: "string", head: "string" },
  "tracker.synced": { op: "string" },
  "policy.overridden": { policy: "string", because: "string", command: "string" },
  "retro.finding": { scope: "string", key: "string", problem: "string", evidence: "string", proposal: "string" },
  "feedback.received": { key: "string", problem: "string", evidence: "string", proposal: "string", source: "object" },
  "feedback.triaged": { key: "string" },
  "run.closed": { merged: "boolean", branch: "string", commit: "string", worktree_removed: "boolean" }
};
var kindOf = (value) => {
  if (Array.isArray(value)) {
    return "array";
  }
  if (typeof value === "object" && value !== null) {
    return "object";
  }
  const kind = typeof value;
  return kind === "string" || kind === "number" || kind === "boolean" ? kind : "other";
};
var rules = {
  "feedback.received": ({ source }) => ["project", "feature", "run_id"].filter((name) => typeof source?.[name] !== "string").map((name) => `source.${name}: string`),
  "feedback.triaged": ({ feature, because }) => {
    const given = [feature, because].filter((value) => value !== void 0);
    return given.length === 1 && typeof given[0] === "string" ? [] : ["exactly one of feature, because: string"];
  }
};
function shapeErrors(event) {
  const missing = Object.entries(required[event.type]).filter(([name, kind]) => kindOf(event.data[name]) !== kind).map(([name, kind]) => `${name}: ${kind}`);
  return [...missing, ...rules[event.type]?.(event.data) ?? []];
}
function assertShape(events) {
  const malformed = events.flatMap((event) => shapeErrors(event).map((error) => `${event.type} ${error}`));
  if (malformed.length > 0) {
    throw new Error(`event shape: ${malformed.join(", ")}`);
  }
}

// shell/context.ts
import { dirname as dirname3, join as join4 } from "node:path";
async function resolvePlace(deps2) {
  const [worktree, commonDir, branch] = await Promise.all([deps2.git.worktree(deps2.cwd), deps2.git.commonDir(deps2.cwd), deps2.git.branch(deps2.cwd)]);
  const mainCheckout = dirname3(commonDir);
  return { worktree, mainCheckout, storePath: join4(mainCheckout, ".team", "team.db"), branch };
}
function resolveFeature(deps2, store, branch, flag3) {
  const given = flag3 ?? deps2.featureFromEnv;
  if (given !== void 0) {
    return given;
  }
  const runs = store.runs();
  const open = runs.filter(({ closed }) => !closed);
  const here = runs.filter((run3) => run3.branch === branch);
  const found2 = only(here.filter(({ closed }) => !closed)) ?? only(here) ?? only(open);
  if (found2) {
    return found2.feature;
  }
  throw new Error(
    open.length > 0 ? `several features have an open Run: ${open.map(({ feature, runId, branch: its }) => `${feature} (${runId}, ${its})`).join(", ")}
  fix: --feature <f>` : `no feature has an open Run
  fix: ${startRun("<f>")}${runs.length > 0 ? `, or --feature <f> for a closed one: ${runs.map(({ feature }) => feature).join(", ")}` : ""}`
  );
}
var only = (runs) => runs.length === 1 ? runs[0] : void 0;

// shell/delivery.ts
import { stat as stat2 } from "node:fs/promises";
async function deliveryOf(git, context, events, state, changes) {
  const started = events.find(({ type }) => type === "run.started");
  if (!started) {
    return void 0;
  }
  const branch = field(started, "branch");
  const paths = new Set(events.filter(({ type }) => type === dispatchedType).map((event) => field(event, "workspace")));
  paths.delete("");
  const feature = await git.findBranch(context.mainCheckout, branch);
  const worktrees = await Promise.all([...paths].map((path) => worktreeOf(git, context, feature?.head, path, changes)));
  const tickets = await Promise.all(state.tickets.map((ticket) => workOf2(git, context.mainCheckout, feature?.head, state, ticket, worktrees)));
  return { branch, ...feature, worktrees, tickets: Object.fromEntries(tickets.flat()) };
}
async function worktreeOf(git, { mainCheckout, worktree }, tip, path, withChanges) {
  try {
    return await readWorktree(git, { mainCheckout, worktree }, tip, path, withChanges);
  } catch (error) {
    return { path, merged: false, isCurrent: false, changes: [], reports: false, error: oneLine(error) };
  }
}
var oneLine = (error) => error.message.replaceAll(/\s+/g, " ").trim();
async function readWorktree(git, { mainCheckout, worktree }, tip, path, withChanges) {
  if (!await isThere(path)) {
    return { path, merged: false, isCurrent: false, changes: [], reports: false };
  }
  const head = await git.commit(path, "HEAD");
  if (!head) {
    throw new Error("HEAD cannot be read");
  }
  const lines = withChanges ? await git.changes(path) : [];
  const changes = lines.filter((line) => !/^\?\? "?\.team\//.test(line));
  const isCurrent = withChanges && await git.worktree(path) === worktree;
  const merged2 = tip !== void 0 && await git.isAncestor(mainCheckout, head, tip);
  return { path, head, merged: merged2, isCurrent, changes, reports: changes.length < lines.length };
}
async function isThere(path) {
  try {
    await stat2(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}
async function workOf2(git, cwd, tip, state, ticket, worktrees) {
  const path = state.workspaces[ticket.no];
  const commit = passed(ticket) ? passedCommit(state, ticket.no) : worktrees.find((worktree) => worktree.path === path)?.head;
  if (!commit) {
    return [];
  }
  if (!tip) {
    return [[ticket.no, { commit, merged: false }]];
  }
  try {
    const base = await git.mergeBase(cwd, tip, commit);
    const merged2 = await git.isAncestor(cwd, commit, tip);
    const tree = merged2 ? void 0 : await git.mergeTree(cwd, tip, commit);
    return [[ticket.no, { commit, merged: merged2, ...base && { base }, ...tree && { tree } }]];
  } catch (error) {
    return [[ticket.no, { commit, merged: false, error: oneLine(error) }]];
  }
}

// shell/inbox-store.ts
import { join as join5 } from "node:path";
function inboxConfig(deps2) {
  try {
    return deps2.config.load(deps2.teamHome);
  } catch (error) {
    const why = error.message.replaceAll(/\s+/g, " ");
    throw new Error(`${why}; fix: set AGENT_TEAM_HOME to the team repo and repair its .team/config.yaml`, { cause: error });
  }
}
async function withInboxStore(deps2, work) {
  const path = join5(deps2.teamHome, ".team", "team.db");
  try {
    if (!await deps2.isDirectory(deps2.teamHome)) {
      throw new Error("no such directory");
    }
    const store = deps2.openStore(path);
    try {
      return work(store);
    } finally {
      store.close();
    }
  } catch (error) {
    const why = error.message.replaceAll(/\s+/g, " ");
    throw new Error(`${path}: ${why}; fix: set AGENT_TEAM_HOME to the team repo and make its .team/ writable`, { cause: error });
  }
}

// shell/observe.ts
var oneLine2 = (text4) => text4.replaceAll(/\s+/g, " ").trim();
function complain(deps2, { message, fix, policy, severity = "error" }) {
  const prefix = severity === "warn" && policy ? `warning [${policy}] ` : "";
  deps2.io.err(`team: ${prefix}${message}
${fix === void 0 ? "" : `  fix: ${fix}
`}`);
  const [body, ownFix] = message.split("\n  fix: ");
  const how = fix ?? ownFix;
  deps2.telemetry.log(severity, oneLine2(body), { ...policy && { "team.policy_ids": [policy] }, ...how && { "team.fix": oneLine2(how) } });
}
function refused(deps2, message, fix, policy) {
  deps2.telemetry.set({ "team.refusal": message, ...policy && { "team.policy_ids": [policy] } });
  deps2.telemetry.count("team.refusals", policy ? { "team.policy_ids": [policy] } : {});
  complain(deps2, { message, fix, policy });
  return 1;
}
function inputFacts(input) {
  const { ticket, role, round, attempt, verdict } = input;
  return {
    ...typeof ticket === "string" && { "team.ticket": ticketNo(ticket) },
    ...typeof role === "string" && { "team.role": role },
    ...typeof round === "number" && { "team.round": round },
    ...typeof attempt === "number" && { "team.attempt": attempt },
    ...typeof verdict === "string" && { "team.verdict": verdict }
  };
}
function taskFacts(dispatched2) {
  const { round, attempt } = dispatched2.data;
  const agent = field(dispatched2, "agent");
  const model = field(dispatched2, "model");
  return {
    "team.ticket": field(dispatched2, "ticket"),
    "team.role": field(dispatched2, "role"),
    ...typeof round === "number" && { "team.round": round },
    ...typeof attempt === "number" && { "team.attempt": attempt },
    "team.catalog": field(dispatched2, "catalog"),
    ...agent && { "team.agent": agent },
    ...model && { "team.model": model },
    "team.task_id": field(dispatched2, "orca_task_id"),
    "team.dispatch_id": field(dispatched2, "dispatch_id")
  };
}
var reportType = "report.submitted";
function sessionFacts(sessions2, agent) {
  const mine = Object.entries(sessions2).filter(([name]) => !agent || name === agent);
  return mine.length === 1 ? { "team.agent": mine[0][0], "team.session_id": mine[0][1] } : {};
}
function observeWorker(deps2, dispatched2) {
  if (dispatched2) {
    deps2.telemetry.set({ ...taskFacts(dispatched2), "team.run_id": dispatched2.runId });
  }
  deps2.telemetry.set(sessionFacts(deps2.sessions, dispatched2 ? field(dispatched2, "agent") : ""));
  if (dispatched2?.traceId) {
    deps2.telemetry.link(dispatched2.traceId);
  }
}
async function rejected(deps2, { name, diagnostics, code, since }) {
  const report = () => {
    if (name === "submit") {
      observeWorker(deps2, void 0);
    }
    deps2.telemetry.log("error", oneLine2(diagnostics));
    return Promise.resolve(code);
  };
  await deps2.telemetry.command(name, report, since);
}
function countDispatch(deps2, event) {
  const { role, round, attempt } = event.data;
  deps2.telemetry.count("team.dispatches");
  if (Number(attempt) > 1) {
    deps2.telemetry.count("team.attempts");
  }
  if (role === "builder" && Number(round) > 1 && Number(attempt) === 1) {
    deps2.telemetry.count("team.fix_rounds");
  }
}
function observe(deps2, { recorded, existing, warnings }) {
  const runId = [...recorded, ...existing].map((event) => event.runId).find((id) => id !== "-");
  if (runId !== void 0) {
    deps2.telemetry.set({ "team.run_id": runId });
  }
  for (const event of [...recorded, ...existing]) {
    if (event.type === dispatchedType) {
      deps2.telemetry.set(taskFacts(event));
    }
  }
  for (const event of recorded) {
    if (event.type === dispatchedType) {
      countDispatch(deps2, event);
    } else if (event.type === reportType) {
      deps2.telemetry.count("team.reports");
    } else if (event.type === "policy.overridden") {
      const policy = field(event, "policy");
      deps2.telemetry.count("team.overrides", { "team.policy_ids": [policy] });
      const fix = warnings.find((warning) => warning.policy === policy)?.fix;
      deps2.telemetry.log("warn", `override ${policy}: ${field(event, "because")}`, {
        "team.policy_ids": [policy],
        ...fix && { "team.fix": oneLine2(fix) }
      });
    }
  }
}

// shell/executor.ts
function traced(deps2, events) {
  const traceId = deps2.telemetry.traceId();
  return traceId ? events.map((event) => ({ ...event, traceId })) : events;
}
function launchOf({ worktree, ...agent }, made) {
  if ("path" in worktree) {
    return { ...agent, worktree };
  }
  const base = made.get(worktree.baseKey);
  if (!base) {
    throw new Error(`plan: the worktree ${worktree.newChild} needs ${worktree.baseKey} first`);
  }
  return { ...agent, worktree: { newChild: worktree.newChild, base } };
}
async function applyEffects(deps2, context, runId, effects) {
  const made = /* @__PURE__ */ new Map();
  await effects.reduce(async (previous, effect) => {
    await previous;
    await applyOne(deps2, context, runId, effect, made);
  }, Promise.resolve());
  return made;
}
async function applyOne(deps2, context, runId, effect, made) {
  switch (effect.kind) {
    case "orca.createRun": {
      made.set(effect.key, await deps2.orca.createRun(effect.objective));
      return;
    }
    case "git.readCommit": {
      const commit = await deps2.git.commit(context.mainCheckout, `refs/heads/${effect.branch}`);
      if (!commit) {
        throw new Error(`no commit for branch "${effect.branch}"; nothing was started
  fix: restore the feature branch, then rerun`);
      }
      made.set(effect.key, commit);
      return;
    }
    case "git.ensureBranch": {
      await deps2.git.ensureBranch(context.worktree, effect.branch, effect.base);
      return;
    }
    case "git.fastForward": {
      const commit = made.get(effect.commitKey);
      if (!commit) {
        throw new Error(`plan: ${effect.path} needs ${effect.commitKey} first`);
      }
      await deps2.git.fastForward(effect.path, commit).catch((error) => {
        const why = error.message.replaceAll(/\s+/g, " ");
        throw new Error(`${effect.path} cannot move to ${commit}: ${why}; nothing was started
  fix: commit or clean what is there, then rerun`, {
          cause: error
        });
      });
      return;
    }
    case "orca.createTask": {
      made.set(effect.key, await deps2.orca.createTask(runId, effect.title, effect.spec));
      return;
    }
    case "orca.startWorker": {
      const taskId = made.get(effect.taskKey);
      if (!taskId) {
        throw new Error(`plan: ${effect.key} needs ${effect.taskKey} first`);
      }
      const { dispatchId, workspace } = await deps2.orca.startWorker(runId, taskId, launchOf(effect.launch, made));
      made.set(effect.key, dispatchId);
      made.set(workspaceKey(effect.key), workspace);
      return;
    }
    case "orca.followUp": {
      const { taskId, dispatchId } = await deps2.orca.followUp(runId, effect.dispatchId, effect.subject, effect.spec).catch((error) => {
        throw new Error(`${error.message}; nothing was started
  fix: ${effect.fresh}`, { cause: error });
      });
      made.set(effect.taskKey, taskId);
      made.set(effect.key, dispatchId);
      made.set(workspaceKey(effect.key), effect.workspace);
      return;
    }
    case "git.merge": {
      const { branch, from, commit, tree, message } = effect;
      const merge = await deps2.git.commitTree(context.mainCheckout, tree, [from, commit], message);
      await deps2.git.moveBranch(context.mainCheckout, branch, from, merge);
      made.set(effect.key, merge);
      return;
    }
    case "orca.removeWorktree": {
      await deps2.orca.removeWorktree(effect.path, effect.discardUntracked);
    }
  }
}
async function applyAfter(deps2, effects) {
  await effects.reduce(async (previous, effect) => {
    await previous;
    await applyOneAfter(deps2, effect);
  }, Promise.resolve());
}
async function applyOneAfter(deps2, effect) {
  const failed = effect.kind === "orca.workerDone" ? "worker_done not sent" : "not in the team inbox";
  try {
    if (effect.kind === "orca.workerDone") {
      await deps2.orca.workerDone(effect.done);
    } else {
      assertShape([effect.event]);
      const config = inboxConfig(deps2);
      const { recorded } = await withInboxStore(deps2, (store) => store.append(traced(deps2, [effect.event])));
      await notify(deps2, { mainCheckout: deps2.teamHome }, config, recorded);
    }
  } catch (error) {
    throw new Error(`${failed} (${error.message})`, { cause: error });
  }
}
async function notify(deps2, context, config, events) {
  const runner = deps2.hooks(context.mainCheckout);
  const calls = events.flatMap((event) => (config.hooks[event.type] ?? []).map((hook) => ({ hook, event })));
  await calls.reduce(async (previous, { hook, event }) => {
    await previous;
    try {
      await runner.run(hook, event);
    } catch (error) {
      complain(deps2, { message: `hook ${hook} on ${event.type} failed: ${error.message}` });
    }
  }, Promise.resolve());
}

// shell/integrate.ts
var attempts = 3;
async function mergeOne(deps2, run3, no, left) {
  const { context, store, checkRoles: checkRoles2, orcaView } = run3;
  const events = store.read(context.feature);
  const state = reconcile(fold(context.feature, events, checkRoles2), events, orcaView);
  const delivery = await deliveryOf(deps2.git, context, events, state, false);
  if (!delivery || !dueTickets(state).some((ticket) => ticket.no === no)) {
    return [];
  }
  const step = integration(state, delivery, no);
  if ("on" in step) {
    return [];
  }
  try {
    const made = await applyEffects(deps2, context, state.runId, step.effects);
    return store.append(traced(deps2, [step.record(made)])).recorded;
  } catch (error) {
    if (left > 1) {
      return mergeOne(deps2, run3, no, left - 1);
    }
    const why = error.message.replaceAll(/\s+/g, " ");
    complain(deps2, { message: `ticket ${no} is not merged: ${why}`, fix: teamOf(context.feature)(`integrate --ticket ${no}`) });
    return [];
  }
}
async function integrateDue(deps2, run3) {
  const { context, store, config, checkRoles: checkRoles2 } = run3;
  const due = dueTickets(fold(context.feature, store.read(context.feature), checkRoles2));
  return due.reduce(async (done, { no }) => {
    const before = await done;
    const merged2 = await mergeOne(deps2, run3, no, attempts);
    await notify(deps2, context, config, merged2);
    return [...before, ...merged2];
  }, Promise.resolve([]));
}

// shell/pipeline.ts
async function viewOf(orca, runId) {
  if (runId === "-") {
    return { tasks: [], workers: [], questions: [], prompts: [] };
  }
  const [tasks, workers, questions] = await Promise.all([orca.tasks(runId), orca.workers(runId), orca.questions(runId)]);
  const prompts = workers.some(({ state }) => !endedWorkers.has(state)) ? await orca.prompts(runId) : [];
  return { tasks, workers, questions, prompts };
}
async function withSnapshot(deps2, { feature, readsChanges = false }, work) {
  const place = await resolvePlace(deps2);
  deps2.telemetry.set({ "team.project": place.mainCheckout });
  const store = deps2.openStore(place.storePath);
  try {
    const context = { ...place, feature: resolveFeature(deps2, store, place.branch, feature) };
    deps2.telemetry.set({ "team.feature": context.feature });
    setRun(deps2, store.read(context.feature));
    return await work(await load(deps2, context, store, readsChanges));
  } finally {
    store.close();
  }
}
function setRun(deps2, events) {
  const started = events.find(({ type }) => type === "run.started");
  if (started) {
    deps2.telemetry.set({ "team.run_id": started.runId });
  }
}
async function load(deps2, context, store, readsChanges) {
  const config = deps2.config.load(context.mainCheckout);
  const roles = checkRoles(config);
  const orcaView = await viewOf(deps2.orca, fold(context.feature, store.read(context.feature), roles).runId);
  const events = store.read(context.feature);
  const state = reconcile(fold(context.feature, events, roles), events, orcaView);
  const delivery = await deliveryOf(deps2.git, context, events, state, readsChanges);
  const { worktree, mainCheckout, branch } = context;
  const { teamBin: teamBin2, skillsDir: skillsDir2, teamHome: teamHome2 } = deps2;
  const snapshot = { state, events, tasks: orcaView.tasks, delivery, worktree, mainCheckout, branch, config, teamBin: teamBin2, skillsDir: skillsDir2, teamHome: teamHome2 };
  return { context, snapshot, orcaView, store };
}
async function runQueryAll(deps2, query) {
  const place = await resolvePlace(deps2);
  deps2.telemetry.set({ "team.project": place.mainCheckout });
  const store = deps2.openStore(place.storePath);
  try {
    const open = store.runs().filter(({ closed }) => !closed);
    return await Promise.all(
      open.map(async ({ feature, runId }) => {
        try {
          const { snapshot } = await load(deps2, { ...place, feature }, store, false);
          return { feature, runId, view: query(snapshot) };
        } catch (error) {
          return { feature, runId, error: error.message.replaceAll(/\s+/g, " ") };
        }
      })
    );
  } finally {
    store.close();
  }
}
function runQuery(deps2, query, options2) {
  return withSnapshot(deps2, { feature: options2.feature }, ({ snapshot }) => Promise.resolve(query(snapshot)));
}
async function readEvents2(deps2, { feature, all }) {
  const place = await resolvePlace(deps2);
  deps2.telemetry.set({ "team.project": place.mainCheckout });
  const store = deps2.openStore(place.storePath);
  try {
    if (all) {
      return store.runs().flatMap((run3) => store.read(run3.feature));
    }
    const named = resolveFeature(deps2, store, place.branch, feature);
    deps2.telemetry.set({ "team.feature": named });
    const events = store.read(named);
    setRun(deps2, events);
    return events.length > 0 ? events : refused(deps2, `feature "${named}" has no Run`, startRun(named));
  } finally {
    store.close();
  }
}
function itemsOf(deps2, store) {
  const runs = store.runs();
  const features = /* @__PURE__ */ new Set([inboxFeature, ...runs.map(({ feature }) => feature)]);
  const events = [...features].flatMap((feature) => store.read(feature)).toSorted((a, b) => a.seq - b.seq);
  return inboxItems(events, new Set(runs.filter(({ closed }) => closed).map(({ feature }) => feature)), deps2.teamHome);
}
function readInbox(deps2) {
  return withInboxStore(deps2, (store) => itemsOf(deps2, store));
}
async function runInbox(deps2, decide) {
  const config = inboxConfig(deps2);
  const recorded = await withInboxStore(deps2, (store) => {
    const decision = decide(itemsOf(deps2, store));
    if (decision.kind === "refusal") {
      return refused(deps2, decision.message, decision.fix);
    }
    const events = traced(deps2, decision.record(/* @__PURE__ */ new Map()));
    assertShape(events);
    return store.append(events).recorded;
  });
  if (typeof recorded === "number") {
    return recorded;
  }
  for (const event of recorded) {
    deps2.io.out(`recorded ${event.type} #${String(event.seq)}
`);
  }
  await notify(deps2, { mainCheckout: deps2.teamHome }, config, recorded);
  return 0;
}
async function runCommand2(deps2, useCase, input, options2) {
  const overrides = options2.overrides ?? /* @__PURE__ */ new Map();
  deps2.telemetry.set(inputFacts(input));
  const outcome = await withSnapshot(deps2, { feature: options2.feature, readsChanges: useCase.readsChanges }, async ({ context, snapshot, orcaView, store }) => {
    if (!useCase.startsRun && snapshot.state.runId === "-") {
      return refused(deps2, `feature "${context.feature}" has no Run`, startRun(context.feature));
    }
    if (snapshot.state.closed && !useCase.takesClosedRun) {
      return refused(deps2, `feature "${context.feature}" is closed: its Run takes no more writes`, startRun("<new-feature>"));
    }
    const verdict = evaluate(useCase.policies, snapshot, input, new Set(overrides.keys()));
    if (verdict.denied) {
      const { message, fix, policy } = verdict.denied;
      return refused(deps2, message, `${fix}, or --override ${policy} --because "<why>"`, policy);
    }
    const decision = useCase.decide(snapshot, input);
    if (decision.kind === "refusal") {
      return refused(deps2, decision.message, decision.fix);
    }
    const { warnings } = verdict;
    const made = await applyEffects(deps2, context, snapshot.state.runId, decision.effects ?? []);
    const toRecord = traced(deps2, [
      ...decision.record(made),
      ...verdict.overridden.map((policy) => overrideEvent(context, snapshot.state.runId, useCase.name, policy, overrides.get(policy) ?? ""))
    ]);
    assertShape(toRecord);
    const appended = store.append(toRecord, useCase.takesClosedRun ? void 0 : context.feature);
    if (appended.closed) {
      return closedMeanwhile(deps2, context.feature, decision.effects ?? [], made);
    }
    observe(deps2, { ...appended, warnings });
    await notify(deps2, context, snapshot.config, appended.recorded);
    const delivered = await deliver(deps2, { context, store, config: snapshot.config, checkRoles: snapshot.state.checkRoles, orcaView });
    return {
      ...appended,
      ...delivered,
      recorded: [...appended.recorded, ...delivered.merged],
      context,
      snapshot,
      made,
      warnings,
      decision
    };
  });
  if (typeof outcome === "number") {
    return outcome;
  }
  printRecorded(deps2, outcome);
  try {
    await applyAfter(deps2, outcome.decision.after ?? []);
  } catch (error) {
    complain(deps2, { message: `${error.message.replaceAll(/\s+/g, " ")}; rerun the same team ${useCase.name}` });
    return 1;
  }
  const { next: next2 } = outcome.decision;
  deps2.io.out(next2 === void 0 ? outcome.items : `next: ${next2}
`);
  return 0;
}
async function deliver(deps2, run3) {
  const { context, store, config, checkRoles: checkRoles2, orcaView } = run3;
  let merged2 = [];
  try {
    merged2 = await integrateDue(deps2, run3);
    const events = store.read(context.feature);
    const after = reconcile(fold(context.feature, events, checkRoles2), events, orcaView);
    const delivery = await deliveryOf(deps2.git, context, events, after, false);
    return { merged: merged2, items: itemLines(nextSteps(after, config, delivery)) };
  } catch (error) {
    const why = error.message.replaceAll(/\s+/g, " ");
    complain(deps2, { message: `recorded, but Git could not be read after it: ${why}`, fix: teamOf(context.feature)("next") });
    return { merged: merged2, items: `next: ${teamOf(context.feature)("next")}
` };
  }
}
var overrideEvent = (context, runId, command, policy, because) => ({
  type: "policy.overridden",
  v: 1,
  feature: context.feature,
  runId,
  actor: "orchestrator",
  data: { policy, because, command }
});
function closedMeanwhile(deps2, feature, effects, made) {
  const idsOf = (kind) => effects.flatMap((effect) => effect.kind === kind && "key" in effect ? [made.get(effect.key) ?? ""] : []);
  const workers = [...idsOf("orca.startWorker"), ...idsOf("orca.followUp")];
  const names2 = [...idsOf("orca.createTask").map((id) => `Task ${id}`), ...workers.map((id) => `worker ${id}`)];
  return refused(
    deps2,
    `feature "${feature}" was closed while this command ran: nothing is recorded${names2.length > 0 ? `, but it made ${names2.join(", ")}` : ""}`,
    workers.length > 0 ? workers.map((id) => `orca orchestration worker-stop --dispatch ${id}`).join(" && ") : startRun("<new-feature>")
  );
}
function printRecorded(deps2, { warnings, recorded, existing, made, decision }) {
  deps2.telemetry.set({
    ...warnings.length > 0 && { "team.policy_ids": warnings.map(({ policy }) => policy), "team.warning": warnings.map(({ message }) => message) }
  });
  for (const warning of warnings) {
    complain(deps2, { ...warning, severity: "warn" });
  }
  for (const event of recorded) {
    deps2.io.out(`recorded ${event.type} #${String(event.seq)}
`);
  }
  for (const event of existing) {
    deps2.io.out(`already recorded: ${event.type} #${String(event.seq)}
`);
  }
  if (recorded.length + existing.length === 0) {
    deps2.io.out("no change: already recorded\n");
  }
  const stray = [...made].filter(([key]) => !isGitKey(key)).map(([, id]) => id);
  if (existing.length > 0 && stray.length > 0) {
    const message = `another call did this step first; what this one made is not recorded: ${stray.join(", ")}`;
    complain(deps2, { message, fix: "stop it in Orca", severity: "warn" });
  }
  for (const note of existing.length > 0 ? [] : decision.notes ?? []) {
    deps2.io.out(`${note}
`);
  }
}

// shell/gate-resolve.ts
async function runGateResolve(deps2, input, flags, options2) {
  const tickets = await Promise.all(
    flags.map(async (flag3) => {
      const file = resolve2(deps2.cwd, flag3.replace(/(?<=\.md):.*$/, ""));
      return { flag: flag3, file, exists: await deps2.isFile(file) };
    })
  );
  return runCommand2(deps2, gateResolve, { ...input, tickets }, options2);
}

// shell/instrument.ts
import { dirname as dirname4 } from "node:path";
function spanned(telemetry, prefix, port) {
  const methods = Object.entries(port).map(
    ([name, method]) => [name, (...args) => telemetry.effect(`${prefix} ${name}`, () => method(...args))]
  );
  return Object.fromEntries(methods);
}
async function catchUp(deps2) {
  try {
    const { storePath } = await resolvePlace(deps2);
    if (await deps2.isFile(storePath)) {
      deps2.openStore(storePath).close();
    }
  } catch {
  }
}
function reviewRolesOf(deps2, project) {
  try {
    return checkRoles(deps2.config.load(project));
  } catch {
    return void 0;
  }
}
function instrumented(deps2) {
  const { telemetry } = deps2;
  return {
    ...deps2,
    git: spanned(telemetry, "git", deps2.git),
    orca: spanned(telemetry, "orca", deps2.orca),
    hooks: (cwd) => spanned(telemetry, "hook", deps2.hooks(cwd)),
    openStore(path) {
      const store = deps2.openStore(path);
      return {
        ...store,
        append: (events, openFeature) => telemetry.effect("store append", () => store.append(events, openFeature)),
        close: () => {
          const project = dirname4(dirname4(path));
          telemetry.export(
            project,
            (seq) => store.readAfter(seq),
            () => reviewRolesOf(deps2, project)
          );
          store.close();
        }
      };
    }
  };
}

// shell/submit.ts
import { resolve as resolve3 } from "node:path";

// usecases/submit.ts
var submit = {
  name: "submit",
  policies: [],
  decide: ({ state, events, config }, { ticket, role, round, attempt, verdict, reportPath, commit }) => {
    const { feature, runId } = state;
    const no = ticketNo(ticket);
    const task = taskOf(events, { ticket, role, round, attempt });
    if (!task) {
      return refuse(
        `feature "${feature}" has no Task for ticket ${no} and role "${role}" in round ${String(round)}, attempt ${String(attempt)}`,
        `check --feature, --ticket, --role, --round and --attempt against your Task; ${teamOf(feature)("log")} lists the Tasks`
      );
    }
    const kind = reviewedRole(config, role) === void 0 ? "work" : "review";
    if (!isVerdict(kind, verdict)) {
      return refuse(`"${verdict}" is not a verdict of ${role}`, `--verdict with one of: ${verdictList(kind)}`);
    }
    if (verdict === "pass" && !commit) {
      return refuse(`a pass of ticket ${no} names the commit it passes`, "add --commit <the sha you reviewed>");
    }
    const taskId = field(task, "orca_task_id");
    const reported2 = events.find((event) => event.type === "report.submitted" && field(event, "orca_task_id") === taskId);
    const same = [verdict, reportPath, commit ?? ""];
    if (reported2 && ["verdict", "report_path", "commit"].some((name, index) => field(reported2, name) !== same[index])) {
      return refuse(
        `${taskId} (ticket ${no}, ${role}) already has another report: ${field(reported2, "verdict")}, ${field(reported2, "report_path")}`,
        `a Task takes one report; ${teamOf(feature)("log")} shows it`
      );
    }
    return plan(
      [
        {
          type: "report.submitted",
          v: 1,
          feature,
          runId,
          actor: "worker",
          idemKey: `report:${taskId}`,
          data: { ticket: no, role, round, orca_task_id: taskId, verdict, report_path: reportPath, ...commit && { commit } }
        }
      ],
      {
        after: [
          {
            kind: "orca.workerDone",
            done: {
              taskId,
              dispatchId: field(task, "dispatch_id"),
              outcome: verdict === "failed" ? "failed" : "succeeded",
              reportPath,
              subject: `${no} ${role} r${String(round)}: ${verdict}`,
              body: `Verdict: ${verdict}
Report: ${reportPath}
`
            }
          }
        ],
        next: "done; end your turn"
      }
    );
  }
};

// shell/submit.ts
async function findTask(deps2, { feature, ticket, role, round, attempt }) {
  const asked = feature ?? deps2.featureFromEnv;
  deps2.telemetry.set(asked ? { "team.feature": asked } : {});
  try {
    const place = await resolvePlace(deps2);
    deps2.telemetry.set({ "team.project": place.mainCheckout });
    if (!await deps2.isFile(place.storePath)) {
      return;
    }
    const store = deps2.openStore(place.storePath);
    try {
      const named = resolveFeature(deps2, store, place.branch, feature);
      deps2.telemetry.set({ "team.feature": named });
      return taskOf(store.read(named), { ticket, role, round, attempt });
    } finally {
      store.close();
    }
  } catch {
    return;
  }
}
async function runSubmit(deps2, flags) {
  const { feature, ticket, role, round, attempt, verdict, report, commit: ref } = flags;
  deps2.telemetry.set(inputFacts(flags));
  observeWorker(deps2, await findTask(deps2, flags));
  const reportPath = resolve3(deps2.cwd, report);
  if (!await deps2.isFile(reportPath)) {
    return refused(deps2, `no report file at ${reportPath}`, "write the report first, or correct --report; a relative path starts at the current directory");
  }
  const commit = ref === void 0 ? void 0 : await deps2.git.commit(deps2.cwd, ref);
  if (ref !== void 0 && !commit) {
    return refused(deps2, `--commit "${ref}" is not a commit in this repository`, "pass the sha git rev-parse HEAD prints, or leave --commit out");
  }
  return runCommand2(deps2, submit, { ticket, role, round, attempt, verdict, reportPath, commit }, { feature });
}

// shell/app.ts
var featureFlag = {
  feature: {
    kind: "parsed",
    parse: String,
    brief: "Feature (default: TEAM_FEATURE, then the Run on the current branch, then the only open Run)",
    optional: true
  }
};
var queryFlags = { ...featureFlag, json: { kind: "boolean", brief: "Print as JSON", optional: true } };
var commandFlags = {
  ...featureFlag,
  override: { kind: "parsed", parse: String, brief: "Policy id to go past, with --because", optional: true, variadic: true },
  because: { kind: "parsed", parse: String, brief: "Why the overrides are right; recorded for the retro", optional: true }
};
function options(flags) {
  const overrides = new Map((flags.override ?? []).map((id) => [id, flags.because ?? ""]));
  if (overrides.size > 0 && !flags.because) {
    throw new Error('--override needs --because "<why>"');
  }
  return { feature: flags.feature, overrides };
}
async function reported(context, name, work) {
  context.process.exitCode = await context.deps.telemetry.command(name, async () => {
    try {
      return await work() ?? 0;
    } catch (error) {
      complain(context.deps, { message: error.message });
      return 1;
    }
  });
}
var statusCommand = buildCommand({
  func(flags) {
    return reported(this, "status", async () => {
      const view = await runQuery(this.deps, status2, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(view)}
` : `${view.feature} (${view.runId}): ${view.stage}
${itemLines(view.next)}`);
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: { brief: "Stage, gates, Tasks and what team next lists" }
});
async function nextOfAll(deps2, json) {
  const runs = await runQueryAll(deps2, next);
  const listed = runs.flatMap((run3) => "view" in run3 && run3.view.length > 0 ? [run3] : []);
  const failed = runs.flatMap((run3) => "error" in run3 ? [run3] : []);
  for (const { feature, error } of failed) {
    complain(deps2, { message: `feature "${feature}": ${error}`, fix: teamOf(feature)("next") });
  }
  if (json) {
    deps2.io.out(`${JSON.stringify(listed.flatMap(({ feature, view }) => view.map((item) => ({ feature, ...item }))))}
`);
  } else if (listed.length > 0) {
    deps2.io.out(listed.map(({ feature, runId, view }) => `${feature} (${runId}):
${itemLines(view)}`).join(""));
  } else if (failed.length === 0) {
    deps2.io.out(itemLines([]));
  }
  return failed.length > 0 ? 1 : 0;
}
var nextCommand = buildCommand({
  func(flags) {
    return reported(this, "next", async () => {
      if (flags.all) {
        return flags.feature === void 0 ? nextOfAll(this.deps, flags.json ?? false) : refused(this.deps, "--all lists every open Run", "leave out --feature, or --all");
      }
      const items = await runQuery(this.deps, next, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(items)}
` : itemLines(items));
      return 0;
    });
  },
  parameters: {
    flags: { ...queryFlags, all: { kind: "boolean", brief: "Every open Run", optional: true, withNegated: false } }
  },
  docs: { brief: "Everything to do now, one command or judgement per line, judgement first" }
});
var logCommand = buildCommand({
  func(flags) {
    return reported(this, "log", async () => {
      const events = await runQuery(this.deps, log, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(events)}
` : events.map((event) => `${logLine(event)}
`).join(""));
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: { brief: "Every event of the feature, oldest first" }
});
var text3 = (brief) => ({ kind: "parsed", parse: String, brief });
var retroAddCommand = buildCommand({
  func(flags) {
    const { scope, key, problem, evidence, proposal } = flags;
    return reported(this, "retro add", () => runCommand2(this.deps, retroAdd, { scope, key, problem, evidence, proposal }, { feature: flags.feature }));
  },
  parameters: {
    flags: {
      ...featureFlag,
      scope: text3("team (the shared flow) or project (this repo)"),
      key: text3("Slug naming the problem, the same each time it recurs, e.g. slow-gate"),
      problem: text3("What went wrong"),
      evidence: text3("Where it shows: file, line, count"),
      proposal: text3("The change that would stop it")
    }
  },
  docs: {
    brief: "Record a retro finding for the feature's Run, open or closed",
    fullDescription: "Record a retro finding (event retro.finding) for the feature's Run; a closed Run needs --feature unless it is on the current branch. The same finding again is recorded once. A team-scoped one also goes to the team inbox (team inbox); when that store cannot be written the finding stays recorded and a rerun delivers it. Refused on another scope, a key that is not a lowercase slug, an empty text, or a feature without a Run."
  }
});
var retroListCommand = buildCommand({
  func(flags) {
    return reported(this, "retro list", async () => {
      if (flags.all && flags.feature !== void 0) {
        return refused(this.deps, "--all lists every feature", "leave out --feature, or --all");
      }
      const events = await readEvents2(this.deps, { feature: flags.feature, all: flags.all });
      if (typeof events === "number") {
        return events;
      }
      const groups = retroList(events);
      this.deps.io.out(flags.json ? `${JSON.stringify(groups)}
` : findingLines(groups));
      return 0;
    });
  },
  parameters: {
    flags: { ...queryFlags, all: { kind: "boolean", brief: "Every feature of this repo; refused with --feature", optional: true, withNegated: false } }
  },
  docs: { brief: "Retro findings grouped by key, most frequent first" }
});
var inboxListCommand = buildCommand({
  func(flags) {
    return reported(this, "inbox", async () => {
      const items = inboxList(await readInbox(this.deps));
      this.deps.io.out(flags.json ? `${JSON.stringify(items)}
` : inboxLines(items));
      return 0;
    });
  },
  parameters: { flags: { json: queryFlags.json } },
  docs: {
    brief: "Team-scoped findings of every project, grouped by key, most frequent first",
    fullDescription: "List the team repo's inbox ($AGENT_TEAM_HOME, default ~/.agents/teams): team-scoped retro findings of every project, grouped by key, most frequent first. An item is open, triaged (a feature takes it) or handled (that Run is closed); declined ones are left out."
  }
});
var inboxTriageCommand = buildCommand({
  func({ feature, decline = false, because }, key) {
    const input = { key, feature, decline, because };
    return reported(this, "inbox triage", () => runInbox(this.deps, (items) => inboxTriage(items, input)));
  },
  parameters: {
    flags: {
      feature: { kind: "parsed", parse: String, brief: "The feature of the team repo that handles it", optional: true },
      decline: { kind: "boolean", brief: "Close it: nothing will be done", optional: true, withNegated: false },
      because: { kind: "parsed", parse: String, brief: "With --decline: why", optional: true }
    },
    positional: { kind: "tuple", parameters: [{ brief: "A key team inbox lists", parse: String, placeholder: "key" }] }
  },
  docs: {
    brief: "Give an inbox item to a feature, or decline it",
    fullDescription: "Record what happens to an inbox item; the latest triage of a key counts. Refused on an unknown key, on both or neither of --feature and --decline, and on --decline without --because."
  }
});
var trackerPendingCommand = buildCommand({
  func(flags) {
    return reported(this, "tracker pending", async () => {
      const ops = await runQuery(this.deps, trackerPending2, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(ops)}
` : pendingLines(ops));
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: {
    brief: "The tracker writes the Run owes, each as the Jizen MCP call to make and the command that records it",
    fullDescription: "List the tracker writes the Run owes (tracker.type jizen with write: true; none otherwise). Make each Jizen MCP call, then run its done command. A ticket with no task gets a create op when tracker.create is true; its other ops wait until it has one. Of its statuses only the latest is listed: in_progress from its first dispatch, awaiting_review once integrated. Each pass or changes requested of a check role is a comment. Each integration is a work log: the agent time since the one before is shown, and the PO chooses the hours to log."
  }
});
var trackerDoneCommand = buildCommand({
  func(flags, op) {
    const { task, hours } = flags;
    return reported(this, "tracker done", () => runCommand2(this.deps, trackerDone, { op, task, hours }, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      task: { kind: "parsed", parse: String, brief: "For a create op: the id create_task returned", placeholder: "id", optional: true },
      hours: { kind: "parsed", parse: Number, brief: "For a work log op: the hours the PO chose", placeholder: "h", optional: true }
    },
    positional: { kind: "tuple", parameters: [{ brief: "An op team tracker pending lists", parse: String, placeholder: "op" }] }
  },
  docs: {
    brief: "Record that the call of a pending op was made",
    fullDescription: "Record (event tracker.synced) that the call of a pending op was made. Refused on an op that is not pending, on a create op without --task, on a work log op without --hours in (0, 24] with at most 2 decimals, and on either flag with any other op."
  }
});
var trackerLinkCommand = buildCommand({
  func(flags, ticket, task) {
    return reported(this, "tracker link", () => runCommand2(this.deps, trackerLink, { ticket, task }, options(flags)));
  },
  parameters: {
    flags: commandFlags,
    positional: {
      kind: "tuple",
      parameters: [
        { brief: "Ticket number in the plan, e.g. 01", parse: String, placeholder: "ticket" },
        { brief: "The id of its Jizen task", parse: String, placeholder: "taskId" }
      ]
    }
  },
  docs: {
    brief: "Tie a ticket to a Jizen task that exists",
    fullDescription: "Tie a ticket to an existing Jizen task; the latest link counts. Refused for a ticket that is not in the plan, or an empty task id."
  }
});
var gateOpenCommand = buildCommand({
  func(flags, gate) {
    return reported(this, "gate open", () => runCommand2(this.deps, gateOpen, { gate, material: flags.material }, options(flags)));
  },
  parameters: {
    flags: { ...commandFlags, material: { kind: "parsed", parse: String, brief: "What the PO decides on" } },
    positional: { kind: "tuple", parameters: [{ brief: "gate1 or gate2", parse: String, placeholder: "gate" }] }
  },
  docs: { brief: "Open a PO gate" }
});
var gateResolveCommand = buildCommand({
  func(flags, gate) {
    const { approve = false, reject = false, answer: answer2, ticket: tickets = [] } = flags;
    return reported(this, "gate resolve", () => runGateResolve(this.deps, { gate, approve, reject, answer: answer2 }, tickets, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      approve: { kind: "boolean", brief: "The PO said yes", optional: true, withNegated: false },
      reject: { kind: "boolean", brief: "The PO said no", optional: true, withNegated: false },
      answer: { kind: "parsed", parse: String, brief: "The PO's answer, in short" },
      ticket: {
        kind: "parsed",
        parse: String,
        brief: "gate1 --approve: a ticket file of the plan and the tickets it waits for, e.g. tickets/02-ui.md:01; refused when the file is missing",
        placeholder: "path[:blocked-by,...]",
        optional: true,
        variadic: true
      }
    },
    positional: { kind: "tuple", parameters: [{ brief: "gate1 or gate2", parse: String, placeholder: "gate" }] }
  },
  docs: { brief: "Record the PO's answer to an open gate; approving gate1 records its tickets" }
});
var dispatchCommand = buildCommand({
  func(flags, role) {
    const { ticket, catalog, tier, fresh, note } = flags;
    return reported(this, "dispatch", () => runCommand2(this.deps, dispatch2, { role, ticket, catalog, tier, fresh, note }, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      ticket: { kind: "parsed", parse: String, brief: "Ticket number in the plan, e.g. 01", placeholder: "NN" },
      catalog: { kind: "parsed", parse: String, brief: "Catalog alias to launch on, whatever its tier", optional: true },
      tier: { kind: "parsed", parse: String, brief: "fast, work or top (default: the role's tier)", optional: true },
      note: { kind: "parsed", parse: String, brief: "What you decided since gate1: a finding overruled, a missing fact", optional: true },
      fresh: { kind: "boolean", brief: "A new worker, not the session of the last one in this role", optional: true, withNegated: false }
    },
    positional: { kind: "tuple", parameters: [{ brief: "A role of .team/config.yaml, e.g. builder", parse: String, placeholder: "role" }] }
  },
  docs: {
    brief: "Start a worker on a ticket's next step, in the ticket's worktree",
    fullDescription: "Start a worker on a ticket's next step. A ticket's first dispatch goes on in a worktree whose tickets all passed and merged, with nothing uncommitted and no Task out, moved forward to the feature branch; with none free it creates a worktree from the feature branch. Later dispatches of the ticket use the same worktree. When the last worker in this role there has finished and ran on the alias picked now, the step goes to that worker's own session (reopened if Orca closed it), so a fix round, a rejected gate2 or the next ticket reaches the worker that knows the work; --fresh starts a new worker instead. --note is recorded and goes word for word to this worker and to every later one on the ticket, the reviewer too; it wins over a review, and a later note over an earlier one. Denied while a worker has a Task in that worktree (one-task-per-ticket), or while as many Tasks are out as flow.max_concurrent_agents (max-concurrent-agents). Each is overridden on its own with --override <id> --because <why>."
  }
});
var submitCommand = buildCommand({
  func(flags) {
    return reported(this, "submit", () => runSubmit(this.deps, flags));
  },
  parameters: {
    flags: {
      ...featureFlag,
      ticket: { kind: "parsed", parse: String, brief: "Ticket number of your Task, e.g. 01", placeholder: "NN" },
      role: { kind: "parsed", parse: String, brief: "Your role in the Task" },
      round: { kind: "parsed", parse: Number, brief: "The round of your Task", placeholder: "n" },
      attempt: { kind: "parsed", parse: Number, brief: "The attempt of your Task, as its submit command gives it", placeholder: "n" },
      verdict: { kind: "parsed", parse: String, brief: "One of the verdicts your Task lists" },
      report: { kind: "parsed", parse: String, brief: "Your report file", placeholder: "path" },
      commit: { kind: "parsed", parse: String, brief: "Your last commit, or the one you reviewed", placeholder: "sha", optional: true }
    }
  },
  docs: { brief: "For a worker: hand in your Task and wake the Orchestrator. Again with the same flags: only wakes it again" }
});
var integrateCommand = buildCommand({
  func(flags) {
    return reported(this, "integrate", () => runCommand2(this.deps, integrate2, { ticket: flags.ticket }, options(flags)));
  },
  parameters: {
    flags: { ...commandFlags, ticket: { kind: "parsed", parse: String, brief: "A passed ticket, e.g. 01", placeholder: "NN" } }
  },
  docs: {
    brief: "Merge a passed ticket's branch into the feature branch, without a checkout",
    fullDescription: "Merge the commit a ticket passed at into the feature branch, without a checkout. Every command that records does this itself; run it when team next lists it, also after the branch was moved back past the merge. Refused on a conflict (dispatch the builder), when Git cannot compare the two, or while the feature branch is checked out somewhere."
  }
});
var closeCommand = buildCommand({
  func(flags) {
    return reported(this, "close", () => runCommand2(this.deps, close, { removeWorktree: flags["remove-worktree"] ?? false }, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      "remove-worktree": {
        kind: "boolean",
        brief: "Then remove the ticket worktrees, with their untracked .team/ reports; refused over other uncommitted changes",
        optional: true,
        withNegated: false
      }
    }
  },
  docs: {
    brief: "Close the Run once every passed ticket is in the feature branch; never merges into the base branch",
    fullDescription: "Close the Run; never merges into the base branch. A closed Run takes no write but retro add, tracker done and tracker link. Denied before gate2 is approved (close-before-gate2), while a Task is dispatched (worker-running), and while a passed ticket is not in the feature branch or its worktree has commits that are not there (ticket-not-integrated). Warns while tracker ops are pending (tracker-pending): they stay pending after close. --remove-worktree is refused from inside a ticket worktree or over uncommitted changes."
  }
});
var initCommand = buildCommand({
  func({ objective, branch, base }, feature) {
    return reported(this, "init", () => runCommand2(this.deps, init, { feature, objective, branch, base }, { feature }));
  },
  parameters: {
    flags: {
      objective: {
        kind: "parsed",
        parse: String,
        brief: "Short title of what the feature delivers, one line, at most 72 characters; Orca shows it as the Run title"
      },
      branch: { kind: "parsed", parse: String, brief: "Feature branch (default: feat/<feature>); reused when it exists", optional: true },
      base: {
        kind: "parsed",
        parse: String,
        brief: "Where a new feature branch starts: a branch, or an exact start such as origin/main or a commit (default: branches.base of the config, else main)",
        optional: true
      }
    },
    positional: { kind: "tuple", parameters: [{ brief: "Feature slug, e.g. csv-export", parse: String, placeholder: "feature" }] }
  },
  docs: {
    brief: "Start a feature: its branch and Orca Run. Again: no change",
    fullDescription: "Start a feature: its branch and Orca Run. Again: no change. A new feature branch starts from the base branch as origin has it now, or from the local one when that is ahead or origin lacks it. Refused when origin cannot be reached or the two have diverged: then --base names the exact start."
  }
});
var app = buildApplication(
  buildRouteMap({
    routes: {
      init: initCommand,
      dispatch: dispatchCommand,
      submit: submitCommand,
      integrate: integrateCommand,
      close: closeCommand,
      status: statusCommand,
      next: nextCommand,
      log: logCommand,
      retro: buildRouteMap({ routes: { add: retroAddCommand, list: retroListCommand }, docs: { brief: "Retro findings" } }),
      // `team inbox` alone lists.
      inbox: buildRouteMap({
        routes: { list: inboxListCommand, triage: inboxTriageCommand },
        defaultCommand: "list",
        docs: { brief: "Feedback for the team repo" }
      }),
      tracker: buildRouteMap({
        routes: { pending: trackerPendingCommand, done: trackerDoneCommand, link: trackerLinkCommand },
        docs: { brief: "Jizen writes the Run owes" }
      }),
      gate: buildRouteMap({ routes: { open: gateOpenCommand, resolve: gateResolveCommand }, docs: { brief: "PO gates" } })
    },
    docs: { brief: "team: run a dev team Run through Orca" }
  }),
  { name: "team" }
);
async function runApp(deps2, argv) {
  let name = "unknown";
  let diagnostics = "";
  const since = performance.now();
  const stdout = { write: deps2.io.out, ...deps2.io.outColorDepth && { getColorDepth: deps2.io.outColorDepth } };
  const stderr = {
    write: (text4) => {
      diagnostics += text4;
      deps2.io.err(text4);
    },
    ...deps2.io.errColorDepth && { getColorDepth: deps2.io.errColorDepth }
  };
  const caller = { stdout, stderr, ...deps2.io.env && { env: deps2.io.env } };
  const inner = instrumented(deps2);
  await run2(app, argv, {
    process: caller,
    forCommand: ({ prefix }) => {
      name = prefix.slice(1).join(" ");
      return { process: caller, deps: inner };
    }
  });
  process.exitCode = caller.exitCode ?? 0;
  if (diagnostics) {
    await rejected(inner, { name, diagnostics, code: Number(process.exitCode), since });
  }
  await catchUp(inner);
}

// main.ts
var telemetryPath = telemetryDb();
var deps = {
  cwd: process.cwd(),
  featureFromEnv: featureFromEnv(),
  teamBin: teamBin(),
  skillsDir: skillsDir(),
  teamHome: teamHome(),
  git: gitCli,
  orca: orcaCli(orcaBin()),
  config: configFile,
  telemetry: telemetryPath === void 0 ? noopTelemetry : sqliteTelemetry(telemetryPath, { "service.name": "team-cli" }),
  sessions: sessions(),
  hooks: scriptHooks,
  openStore: openSqliteStore,
  isFile,
  isDirectory,
  io: {
    out: (text4) => process.stdout.write(text4),
    err: (text4) => process.stderr.write(text4),
    env: parserEnv(),
    ...process.stdout.isTTY && { outColorDepth: () => process.stdout.getColorDepth() },
    ...process.stderr.isTTY && { errColorDepth: () => process.stderr.getColorDepth() }
  }
};
try {
  await runApp(deps, process.argv.slice(2));
} catch (error) {
  process.stderr.write(`team: ${error.message}
`);
  process.exitCode = 1;
}
/*! Bundled license information:

@stricli/core/dist/index.js:
  (* v8 ignore next -- @preserve *)
  (* v8 ignore if -- @preserve *)
  (* v8 ignore else -- @preserve *)
*/
