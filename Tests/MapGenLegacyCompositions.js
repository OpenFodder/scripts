// Wrapper for fixed-seed legacy diversity fixtures. The composition picker is
// tested separately by MapGenVisualCompositionContracts and live batches.
(function() {
    OpenFodder.start();
    var original = MapGen.Integration.CampaignOptions;
    MapGen.Integration.CampaignOptions = function() {
        var options = original.call(this);
        options.Overrides = options.Overrides || {};
        if(!options.Overrides.hasOwnProperty("VisualComposition"))
            options.Overrides.VisualComposition = false;
        return options;
    };
    try {
        OpenFodder.createPhases(1, Scenario.Random);
    } finally {
        MapGen.Integration.CampaignOptions = original;
    }
})();
