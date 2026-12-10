const test = require("node:test");
const assert = require("node:assert/strict");
const migration = require("../migrations/001-create-schema-info");

test("starter migration definitions run up and down without errors", () => {
  const calls = [];
  const pgm = {
    createTable(name, columns) {
      calls.push({ action: "createTable", name, columns });
    },
    dropTable(name) {
      calls.push({ action: "dropTable", name });
    },
    func(expression) {
      return expression;
    }
  };

  assert.doesNotThrow(() => migration.up(pgm));
  assert.doesNotThrow(() => migration.down(pgm));
  assert.deepEqual(calls.map((call) => call.action), ["createTable", "dropTable"]);
  assert.equal(calls[0].name, "schema_info");
});
