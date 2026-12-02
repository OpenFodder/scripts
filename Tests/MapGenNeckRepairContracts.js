// Run with grammar_jungle_neck / normal / 145913 through the executable.
// The original 260908106 regression now accepts without gate repair; retain it
// in the native matrix and exercise the repair itself with this seed.
var neckRepairs = 0, gateConstrict = MapGen.Repair.ConstrictActualRoute;
MapGen.Repair.ConstrictActualRoute = function(c) {
    var changed = gateConstrict.call(this, c);
    if(changed) ++neckRepairs;
    return changed;
};
OpenFodder.start(); OpenFodder.createPhases(1, Scenario.Random);
MapGen.Repair.ConstrictActualRoute = gateConstrict;

var neckChecks = [];
function checkNeck(ok, message) {
    if(!ok) throw new Error('Neck repair contract: ' + message);
    neckChecks.push(message);
}
var generatedNeck = Session.MapGenContext;
checkNeck(neckRepairs > 0, 'the real layout exercises gate repair');
checkNeck(generatedNeck.Attempt === 0, 'targeted repair seed accepts its first attempt');
checkNeck(generatedNeck.Materialized && generatedNeck.LiveValidation.ok,
    'repaired map passes materialized gameplay validation');
checkNeck(generatedNeck.Tactical.routeWidth.narrowFractionAtMost3 >=
    generatedNeck.Profile.MinRouteNarrowFractionAtMost3, 'semantic neck coverage meets the unchanged threshold');
checkNeck(generatedNeck.Tactical.finalRouteWidth.narrowFractionAtMost7 >=
    generatedNeck.Profile.MinFinalRouteNarrowFractionAtMost7, 'rendered neck coverage meets the unchanged threshold');

var gates = MapGen.Layout.RouteArchetypes, L = MapGen.Layers;
var gateContext = MapGen.Context.Create({Seed:1, Profile:{Width:40, Height:40}});
var gatePath = L.Create(40, 40, 0);
L.Set(gateContext.Layers.owner, 20, 20, L.Owner.OPEN);
gateContext.Placements.decor = [{point:{x:20,y:20}}];
checkNeck(!gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, true),
    'first pass preserves the established decorative clearance');
gateContext.RepairPasses = 1;
checkNeck(gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, true),
    'a failed repair can reclaim cosmetic ground-detail clearance');
L.Set(gateContext.Layers.owner, 20, 20, L.Owner.CLEARING);
checkNeck(!gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, false),
    'ordinary cover retains clearing ownership');
checkNeck(!gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, true),
    'neck repair retains clearing ownership');
L.Set(gateContext.Layers.owner, 20, 20, L.Owner.OPEN);
gateContext.Placements.enemies = [{point:{x:22,y:20}}];
checkNeck(!gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, true),
    'enemy clearance survives decorative-detail exclusion');
gateContext.Placements.enemies = [];
L.Set(gateContext.Layers.occupied, 20, 20, 1);
checkNeck(!gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, true),
    'solid decoration remains protected');
L.Set(gateContext.Layers.occupied, 20, 20, 0);
L.Set(gatePath, 20, 20, 1);
checkNeck(!gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, true),
    'measured route stays open');
L.Set(gatePath, 20, 20, 0);
gateContext.Anchors = {start:{x:20,y:20}};
gateContext.PlannedSites = [{point:{x:20,y:20},radius:1,approach:2}];
checkNeck(!gates.CanStampActualGateCover(gateContext, gatePath, 20, 20, true),
    'planned spawn retains its approach clearance');
checkNeck(MapGen.Repair.NeedsRouteConstrictionRepair({reasons:['final_route_visible_neck_fraction_too_low:3/6']}) &&
    MapGen.Repair.NeedsRouteConstrictionRepair({reasons:['final_route_visible_neck_run_too_short:1/2']}),
    'rendered neck failures enter constriction repair');

// Mixed repairs must still refresh water/connectivity; two cover-only repairs
// may share the render without restoring the previous broad reservations.
var repair = MapGen.Repair, savedTrim = repair.TrimWaterCoverage,
    savedGrow = repair.GrowTreesToTarget,
    savedConnection = MapGen.Layout.RepairPlacementConnections,
    savedRouteCover = MapGen.Terrain.RouteCoverRepair.Run;
var trimCalls = 0, growCalls = 0;
try {
    repair.ConstrictActualRoute = function() { return true; };
    repair.TrimWaterCoverage = function() { ++trimCalls; return true; };
    repair.GrowTreesToTarget = function() { ++growCalls; return true; };
    MapGen.Layout.RepairPlacementConnections = function() { return false; };
    MapGen.Terrain.RouteCoverRepair.Run = function() { return false; };
    var c = {Profile: {}};
    checkNeck(repair.Run(c, {ok:false, warnings:[], reasons:['route_neck_fraction_too_low:4/5',
        'tree_coverage_too_low:10/20']}) && c.RepairCoverOnly && growCalls === 1,
        'gate and tree growth preserve cover-only repair');
    c = {Profile: {}};
    checkNeck(repair.Run(c, {ok:false, warnings:[], reasons:['route_neck_fraction_too_low:4/5',
        'water_coverage_too_high:20/10']}) && !c.RepairCoverOnly && trimCalls === 1,
        'water changes retain the full terrain refresh');
} finally {
    repair.ConstrictActualRoute = gateConstrict;
    repair.TrimWaterCoverage = savedTrim;
    repair.GrowTreesToTarget = savedGrow;
    MapGen.Layout.RepairPlacementConnections = savedConnection;
    MapGen.Terrain.RouteCoverRepair.Run = savedRouteCover;
}
var neckFile = new FileIO('mapgen_neck_contracts.json', false);
neckFile.writeLine(JSON.stringify({ok:true, passed:neckChecks})); neckFile.close();
