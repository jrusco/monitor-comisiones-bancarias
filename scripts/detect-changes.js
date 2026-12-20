#!/usr/bin/env node

/**
 * Detects changes between old and new data.json versions.
 * Run AFTER scrapers update data.json, BEFORE git commit.
 *
 * Usage: node scripts/detect-changes.js
 * Compares data.json in working tree vs last committed version.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHANGELOG_PATH = path.join(__dirname, '..', 'changelog.json');
const DATA_PATH = path.join(__dirname, '..', 'data.json');
const { DEFAULT_PROVINCE } = require('./fees/index.js');

function getOldData() {
    try {
        const raw = execSync('git show HEAD:data.json', { encoding: 'utf-8' });
        return JSON.parse(raw);
    } catch {
        return [];
    }
}

function getNewData() {
    return JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
}

function detectChanges(oldEntities, newEntities) {
    const changes = [];
    const now = new Date().toISOString();

    for (const newEntity of newEntities) {
        const oldEntity = oldEntities.find(e => e.id === newEntity.id);
        if (!oldEntity) {
            changes.push({
                date: now,
                entity: newEntity.id,
                entityName: newEntity.name,
                changes: [{ concept: 'Nueva entidad', field: 'entity', from: null, to: newEntity.name }],
            });
            continue;
        }

        const feeChanges = [];
        for (const newFee of newEntity.fees) {
            const oldFee = oldEntity.fees.find(
                f => f.concept === newFee.concept && f.term === newFee.term
            );
            if (!oldFee) {
                feeChanges.push({
                    concept: newFee.concept,
                    field: 'fee',
                    from: null,
                    to: `${newFee.rate} (${newFee.term})`,
                });
                continue;
            }
            if (oldFee.rate !== newFee.rate) {
                feeChanges.push({ concept: newFee.concept, field: 'rate', from: oldFee.rate, to: newFee.rate });
            }
        }
        for (const oldFee of oldEntity.fees) {
            const stillThere = newEntity.fees.find(
                f => f.concept === oldFee.concept && f.term === oldFee.term
            );
            if (!stillThere) {
                feeChanges.push({
                    concept: oldFee.concept,
                    field: 'fee',
                    from: `${oldFee.rate} (${oldFee.term})`,
                    to: null,
                });
            }
        }

        feeChanges.push(...provinceChanges(oldEntity.ratesByProvince, newEntity.ratesByProvince));

        feeChanges.push(...cuotasChanges(oldEntity.cuotas, newEntity.cuotas));

        if (feeChanges.length > 0) {
            changes.push({
                date: now,
                entity: newEntity.id,
                entityName: newEntity.name,
                changes: feeChanges,
            });
        }
    }

    return changes;
}

// Changes in ratesByProvince (Mercado Pago, issue 92). Each entry has the
// same fields as a top-level fee change plus `province`, so older readers
// of changelog.json still read it. A rate change is field "rate"; a row
// whose term changed shows as the old row removed and the new row added.
function provinceChanges(oldRates, newRates) {
    const changes = [];
    if (!newRates && !oldRates) return changes;
    if (!oldRates) {
        changes.push({
            concept: 'Comisiones por provincia',
            field: 'ratesByProvince',
            from: null,
            to: `${Object.keys(newRates).length} jurisdicciones`,
        });
        return changes;
    }
    if (!newRates) {
        changes.push({ concept: 'Comisiones por provincia', field: 'ratesByProvince', from: `${Object.keys(oldRates).length} jurisdicciones`, to: null });
        return changes;
    }
    const names = [...new Set([...Object.keys(oldRates), ...Object.keys(newRates)])].sort((a, b) => a.localeCompare(b, 'es'));
    for (const province of names) {
        // The default province's rows are the top-level fees, already
        // compared above. Recording them here would log each change twice.
        if (province === DEFAULT_PROVINCE) continue;
        const before = oldRates[province];
        const after = newRates[province];
        if (!before || !after) {
            changes.push({ province, concept: 'Provincia', field: 'province', from: before ? province : null, to: after ? province : null });
            continue;
        }
        const same = (a) => (b) => a.concept === b.concept && a.term === b.term;
        for (const fee of after) {
            const old = before.find(same(fee));
            if (!old) {
                changes.push({ province, concept: fee.concept, field: 'fee', from: null, to: `${fee.rate} (${fee.term})` });
            } else if (old.rate !== fee.rate) {
                changes.push({ province, concept: fee.concept, field: 'rate', from: old.rate, to: fee.rate });
            }
        }
        for (const fee of before) {
            if (!after.find(same(fee))) {
                changes.push({ province, concept: fee.concept, field: 'fee', from: `${fee.rate} (${fee.term})`, to: null });
            }
        }
    }
    return changes;
}

// Changes in the cost of cuotas sin interés (issue 91): the financing and,
// where the plan has its own, the commission.
function cuotasChanges(oldCuotas, newCuotas) {
    const counts = (c) => (c ? `${c.plans.map((p) => p.cuotas).join(', ')} cuotas` : null);
    const changes = [];
    if (counts(oldCuotas) !== counts(newCuotas)) {
        changes.push({ concept: 'Crédito en cuotas sin interés', field: 'cuotas', from: counts(oldCuotas), to: counts(newCuotas) });
    }
    if (!oldCuotas || !newCuotas) return changes;
    const label = (rate) => (rate ? `${rate}% + IVA` : null);
    for (const plan of newCuotas.plans) {
        const old = oldCuotas.plans.find((p) => p.cuotas === plan.cuotas);
        if (!old) continue;
        for (const [field, name] of [['financing', 'costo financiero'], ['arancel', 'comisión']]) {
            if (old[field] === plan[field]) continue;
            changes.push({ concept: `Crédito en ${plan.cuotas} cuotas sin interés, ${name}`, field, from: label(old[field]), to: label(plan[field]) });
        }
    }
    return changes;
}

function appendChangelog(newChanges, changelogPath = CHANGELOG_PATH) {
    let changelog = [];
    if (fs.existsSync(changelogPath)) {
        changelog = JSON.parse(fs.readFileSync(changelogPath, 'utf-8'));
    }
    changelog.push(...newChanges);
    fs.writeFileSync(changelogPath, JSON.stringify(changelog, null, 2), 'utf-8');
}

function main() {
    const oldData = getOldData();
    const newData = getNewData();
    const changes = detectChanges(oldData, newData);

    if (changes.length === 0) {
        console.log('No fee changes detected.');
        return;
    }

    console.log(`Detected ${changes.length} entity change(s):`);
    for (const change of changes) {
        for (const c of change.changes) {
            const where = c.province ? ` (${c.province})` : '';
            console.log(`  ${change.entityName}${where}: ${c.concept} ${c.field} ${c.from} → ${c.to}`);
        }
    }

    appendChangelog(changes);
    console.log('Changelog updated.');
}

if (require.main === module) {
    main();
} else {
    module.exports = { detectChanges, appendChangelog };
}
