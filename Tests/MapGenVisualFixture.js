// Native-only fixture wrapper. The runner restores this one-line JSON input.
(function() {
    var file = new FileIO("mapgen_visual_fixture.json", true);
    if(!file.isOpen()) throw new Error("Missing visual fixture options");
    var overrides = JSON.parse(file.readLine()); file.close();
    var original = MapGen.Integration.CampaignOptions;
    MapGen.Integration.CampaignOptions = function() {
        var options = original.call(this);
        if(options.ProfileName === "grammar_jungle" && overrides.VisualComposition === "cliff_country")
            options.Overrides.CompositionVariants = MapGen.ProfileCompositions.grammar_jungle.filter(function(v) {
                return v.name === "inland_trails";
            });
        for(var key in overrides) if(overrides.hasOwnProperty(key)) options.Overrides[key] = overrides[key];
        return options;
    };
    OpenFodder.start();
    OpenFodder.createPhases(1, Scenario.Random);
    var c = Session.MapGenContext, output = new FileIO("mapgen_visual_fixture_result.json", false);
    output.writeLine(JSON.stringify({profile:c.Profile, log:c.Log, cliffs:c.Cliffs || [],
        composition:c.Profile.VisualComposition, water:c.Validation.metrics.Coverage.water,
        materialized:c.Materialized, live:c.LiveValidation, regional:c.RegionalPlan}));
    output.close();
})();
