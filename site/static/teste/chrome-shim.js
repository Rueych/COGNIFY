(function () {
  var role = document.currentScript.getAttribute("data-role");
  var host = window.parent !== window ? window.parent : window;
  var demo = host.__nnDemo = host.__nnDemo || { state: {}, listeners: [], msg: {} };

  demo.msg[role] = [];
  demo.listeners = demo.listeners.filter(function (l) { return l.role !== role; });

  function parse(raw) { return raw === undefined ? undefined : JSON.parse(raw); }

  function pick(keys) {
    var out = {};
    if (keys === null || keys === undefined) {
      Object.keys(demo.state).forEach(function (k) { out[k] = parse(demo.state[k]); });
    } else if (typeof keys === "string" || Array.isArray(keys)) {
      [].concat(keys).forEach(function (k) {
        if (k in demo.state) out[k] = parse(demo.state[k]);
      });
    } else {
      Object.keys(keys).forEach(function (k) {
        out[k] = k in demo.state ? parse(demo.state[k]) : keys[k];
      });
    }
    return out;
  }

  function reply(value, cb) {
    if (typeof cb === "function") { cb(value); return undefined; }
    return Promise.resolve(value);
  }

  var local = {
    get: function (keys, cb) { return reply(pick(keys), cb); },
    set: function (items, cb) {
      var changes = {};
      Object.keys(items).forEach(function (k) {
        changes[k] = { oldValue: parse(demo.state[k]), newValue: parse(JSON.stringify(items[k])) };
        demo.state[k] = JSON.stringify(items[k]);
      });
      setTimeout(function () {
        demo.listeners.forEach(function (l) {
          try { l.fn(parse(JSON.stringify(changes)), "local"); } catch (e) {}
        });
      }, 0);
      return reply(undefined, cb);
    },
    remove: function (keys, cb) {
      var list = Array.isArray(keys) ? keys : [keys];
      var changes = {};
      list.forEach(function (k) {
        if (k in demo.state) {
          changes[k] = { oldValue: parse(demo.state[k]), newValue: undefined };
          delete demo.state[k];
        }
      });
      if (Object.keys(changes).length) {
        setTimeout(function () {
          demo.listeners.forEach(function (l) {
            try { l.fn(parse(JSON.stringify(changes)), "local"); } catch (e) {}
          });
        }, 0);
      }
      return reply(undefined, cb);
    },
    clear: function (cb) {
      var changes = {};
      Object.keys(demo.state).forEach(function (k) {
        changes[k] = { oldValue: parse(demo.state[k]), newValue: undefined };
        delete demo.state[k];
      });
      if (Object.keys(changes).length) {
        setTimeout(function () {
          demo.listeners.forEach(function (l) {
            try { l.fn(parse(JSON.stringify(changes)), "local"); } catch (e) {}
          });
        }, 0);
      }
      return reply(undefined, cb);
    }
  };

  var sync = {
    get: function (keys, cb) { return reply({}, cb); },
    set: function (items, cb) { return reply(undefined, cb); }
  };

  function dispatch(target, msg, cb) {
    var answered = false, open = false;
    function respond(value) {
      if (answered) return;
      answered = true;
      if (typeof cb === "function") cb(value);
    }
    (demo.msg[target] || []).forEach(function (fn) {
      if (fn(msg, {}, respond) === true) open = true;
    });
    if (!open) respond(undefined);
    return Promise.resolve();
  }

  function pageFrame() { return host.document.getElementById("nn-pagina"); }

  function currentTab() {
    var f = pageFrame();
    return {
      id: 1,
      active: true,
      title: f && f.contentDocument ? f.contentDocument.title : "",
      url: f ? f.contentWindow.location.href : ""
    };
  }

  var idle = { addListener: function () {} };

  var api = {
    runtime: {
      id: "Cognify-demo",
      onMessage: { addListener: function (fn) { demo.msg[role].push(fn); } },
      onInstalled: idle,
      onStartup: idle,
      sendMessage: function (msg, cb) { return dispatch("background", msg, cb); }
    },
    storage: {
      local: local,
      sync: sync,
      onChanged: { addListener: function (fn) { demo.listeners.push({ role: role, fn: fn }); } }
    },
    tabs: {
      onCreated: idle,
      onRemoved: idle,
      onUpdated: idle,
      query: function (q, cb) { return reply([currentTab()], cb); },
      sendMessage: function (id, msg) { return dispatch("page", msg); }
    },
    scripting: {
      executeScript: function (injection, cb) {
        var out = null;
        try {
          out = [{ result: pageFrame().contentWindow.eval("(" + injection.func.toString() + ")()") }];
        } catch (e) {}
        return reply(out, cb);
      }
    },
    action: {
      setBadgeText: function () {},
      setBadgeBackgroundColor: function () {}
    },
    contextMenus: {
      removeAll: function (cb) { if (cb) cb(); },
      create: function () {},
      onClicked: idle
    },
    windows: {
      onCreated: idle,
      remove: function () { return Promise.resolve(); }
    }
  };

  Object.defineProperty(window, "chrome", { value: api, configurable: true, writable: true });
})();
