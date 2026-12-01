const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { STARTING_BALANCE, createEconomy } = require('../economy');

test('creates and persists a starting balance and inventory', async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dibot-economy-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));

    const economy = createEconomy(directory);
    assert.equal(await economy.getBalance('user-1'), STARTING_BALANCE);

    const purchase = await economy.purchase('user-1', 'badge_collezionista', 2);
    assert.equal(purchase.success, true);
    assert.equal(purchase.balance, STARTING_BALANCE - 500);
    assert.equal(purchase.inventoryCount, 2);

    const reloadedEconomy = createEconomy(directory);
    assert.equal(await reloadedEconomy.getBalance('user-1'), STARTING_BALANCE - 500);
    assert.deepEqual(await reloadedEconomy.getInventory('user-1'), {
        badge_collezionista: 2,
    });
});

test('serializes concurrent purchases and rejects purchases beyond the balance', async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dibot-economy-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));

    const economy = createEconomy(directory);
    const purchases = await Promise.all(
        Array.from({ length: 12 }, () => economy.purchase('user-2', 'badge_collezionista')),
    );

    assert.equal(purchases.filter((purchase) => purchase.success).length, 4);
    assert.equal(await economy.getBalance('user-2'), 0);
    assert.deepEqual(await economy.getInventory('user-2'), {
        badge_collezionista: 4,
    });
});
