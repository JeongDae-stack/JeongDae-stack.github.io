const sanitizeHtml = require("sanitize-html");

const videoHosts = ["www.youtube.com", "www.youtube-nocookie.com", "player.vimeo.com"];

function absoluteUrl(value, source) {
    if (!value.trim()) return "";
    try {
        const url = new URL(value, source);
        return url.protocol === "https:" ? url.href : "";
    } catch {
        return "";
    }
}

function sanitizePatchNoteHtml(html, source) {
    const color = /^(?:#[\da-f]{3,8}|rgba?\([\d.,%\s]+\)|[a-z]+)$/i;
    return sanitizeHtml(html, {
        allowedTags: [
            "h1", "h2", "h3", "h4", "h5", "h6", "p", "div", "span", "br", "hr",
            "strong", "b", "em", "i", "u", "s", "del", "sub", "sup", "blockquote",
            "ul", "ol", "li", "pre", "code", "a", "img", "figure", "figcaption",
            "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
            "video", "source", "iframe"
        ],
        allowedAttributes: {
            "*": ["style"],
            a: ["href", "title", "target", "rel"],
            img: ["src", "alt", "width", "height", "loading", "decoding"],
            ol: ["start"],
            li: ["value"],
            th: ["colspan", "rowspan", "scope"],
            td: ["colspan", "rowspan"],
            video: ["src", "poster", "controls", "preload", "playsinline", "width", "height"],
            source: ["src", "type"],
            iframe: ["src", "title", "loading", "allow", "allowfullscreen", "sandbox", "referrerpolicy"]
        },
        allowedStyles: {
            "*": {
                color: [color],
                "background-color": [color],
                "font-size": [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/],
                "font-weight": [/^(?:normal|bold|[1-9]00)$/],
                "font-style": [/^(?:normal|italic)$/],
                "text-align": [/^(?:left|right|center|justify)$/],
                "text-decoration": [/^(?:none|underline|line-through)$/],
                "white-space": [/^(?:normal|pre-wrap|pre-line)$/]
            }
        },
        allowedSchemes: ["https"],
        allowProtocolRelative: false,
        allowedIframeHostnames: videoHosts,
        transformTags: {
            a: (tagName, attributes) => ({
                tagName,
                attribs: {
                    ...attributes,
                    href: absoluteUrl(attributes.href || "", source),
                    target: "_blank",
                    rel: "noopener noreferrer"
                }
            }),
            img: (tagName, attributes) => ({
                tagName,
                attribs: {
                    ...attributes,
                    src: absoluteUrl(attributes.src || attributes["data-src"] || "", source),
                    loading: "lazy",
                    decoding: "async"
                }
            }),
            video: (tagName, attributes) => {
                const attribs = {
                    ...attributes,
                    controls: "",
                    playsinline: "",
                    preload: "none"
                };
                if (attributes.src) attribs.src = absoluteUrl(attributes.src, source);
                if (attributes.poster) attribs.poster = absoluteUrl(attributes.poster, source);
                return { tagName, attribs };
            },
            source: (tagName, attributes) => ({
                tagName,
                attribs: { ...attributes, src: absoluteUrl(attributes.src || "", source) }
            }),
            iframe: (tagName, attributes) => {
                const src = absoluteUrl(attributes.src || "", source);
                if (!src || !videoHosts.includes(new URL(src).hostname)) {
                    return {
                        tagName: "a",
                        attribs: { href: src, target: "_blank", rel: "noopener noreferrer" },
                        text: "영상 원본 보기"
                    };
                }
                return {
                    tagName,
                    attribs: {
                        src,
                        title: attributes.title || "패치노트 영상",
                        loading: "lazy",
                        allow: "fullscreen; picture-in-picture",
                        allowfullscreen: "",
                        sandbox: "allow-scripts allow-same-origin allow-presentation",
                        referrerpolicy: "strict-origin-when-cross-origin"
                    }
                };
            }
        },
        exclusiveFilter: frame => ["img", "source"].includes(frame.tag) && !frame.attribs.src
    });
}

module.exports = { sanitizePatchNoteHtml };
