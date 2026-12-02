// Injected native contract: exercise the normal-game failure recorder without
// exhausting real generation attempts.
(function() {
    var resultFile = new FileIO("mapgen_failure_contract_result.json", false);
    var originalContext;
    var originalRandomMap;
    var originalSeed;
    var originalDiagnostics;
    var originalGenerateCampaign;
    var originalStoreContext;
    var originalPrintValidation;
    var originalWriteContextMetadata;
    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);
        originalContext = Session.MapGenContext;
        originalRandomMap = Settings.RandomMap;
        originalSeed = Settings.Seed;
        originalDiagnostics = MapGen.Integration.DiagnosticsEnabled;
        originalGenerateCampaign = MapGen.GenerateCampaign;
        originalStoreContext = MapGen.Integration.StoreContext;
        originalPrintValidation = MapGen.Integration.PrintValidation;
        originalWriteContextMetadata = MapGen.Integration.WriteContextMetadata;
        Settings.RandomMap = { Enabled: true, Seed: 0 };
        Settings.Seed = 999;
        Session.MapGenContext = {
            RequestedSeed: 0,
            Seed: 4294967295,
            Profile: { Name: "grammar_ice" },
            Width: 96,
            Height: 72,
            Validation: { reasons: ["route_neck_fraction_too_low:4/5"] },
            Retry: { totalAttempts: 5, selectedAttempt: 4, selectedSeed: 4294967295,
                attempts: [{ reasons: ["route_neck_fraction_too_low:4/5"] }] }
        };
        MapGen.Integration.DiagnosticsEnabled = function() { return false; };
        MapGen.GenerateCampaign = function() { return Session.MapGenContext; };
        MapGen.Integration.StoreContext = function() {};
        MapGen.Integration.PrintValidation = function() {};
        MapGen.Integration.WriteContextMetadata = function() {};
        Scenario.Random.RecordFailure("route_neck_fraction_too_low:4/5");
        var saved = new FileIO("mapgen_failure_0.json", true);
        var payload = saved.isOpen() ? JSON.parse(saved.readLine()) : null;
        if(saved.isOpen()) saved.close();
        var ok = !!payload && payload.requestedSeed === 0 && payload.seed === 0 &&
            payload.selectedSeed === 4294967295 && payload.profile === "grammar_ice" &&
            payload.width === 96 && payload.height === 72 &&
            payload.reasons.indexOf("route_neck_fraction_too_low:4/5") >= 0 &&
            payload.retry.attempts[0].reasons.indexOf("route_neck_fraction_too_low:4/5") >= 0 &&
            payload.validation === undefined;
        var errorText = "";
        try {
            MapGen.Integration.GenerateMaterializedMap({ Seed: 0, ProfileName: "grammar_ice" }, false);
        } catch(error) {
            errorText = String(error);
        }
        ok = ok && errorText.indexOf("requested seed 0") >= 0 &&
            errorText.indexOf("profile grammar_ice") >= 0 &&
            errorText.indexOf("dimensions 96x72") >= 0;
        resultFile.writeLine(JSON.stringify({ ok: ok, requestedSeed: payload ? payload.requestedSeed : null,
            error: errorText }));
        if(!ok) throw new Error("MapGen failure diagnostics contract failed: " + errorText);
    } finally {
        Session.MapGenContext = originalContext;
        Settings.RandomMap = originalRandomMap;
        Settings.Seed = originalSeed;
        MapGen.Integration.DiagnosticsEnabled = originalDiagnostics;
        MapGen.GenerateCampaign = originalGenerateCampaign;
        MapGen.Integration.StoreContext = originalStoreContext;
        MapGen.Integration.PrintValidation = originalPrintValidation;
        MapGen.Integration.WriteContextMetadata = originalWriteContextMetadata;
        resultFile.close();
    }
})();
