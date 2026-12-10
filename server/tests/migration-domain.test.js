const test = require("node:test");
const assert = require("node:assert/strict");
const migration = require("../migrations/002-tazo-domain");

test("domain migration creates core tables and rolls back", () => {
  const actions = [];
  const pgm = {
    createExtension(name) { actions.push(["createExtension", name]); },
    createTable(name) { actions.push(["createTable", name]); },
    createIndex(table, columns) { actions.push(["createIndex", table, columns]); },
    addConstraint(table, name) { actions.push(["addConstraint", table, name]); },
    dropTable(name) { actions.push(["dropTable", name]); },
    func(expression) { return expression; }
  };
  assert.doesNotThrow(() => migration.up(pgm));
  assert.doesNotThrow(() => migration.down(pgm));
  assert.ok(actions.some((action) => action[0] === "createTable" && action[1] === "users"));
  assert.ok(actions.some((action) => action[0] === "createTable" && action[1] === "messages"));
  assert.equal(actions.filter((action) => action[0] === "dropTable").length, 9);
});
