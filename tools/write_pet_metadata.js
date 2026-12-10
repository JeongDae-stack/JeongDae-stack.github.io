const fs = require("fs");
const path = require("path");

const dataDirectory = path.join(__dirname, "..", "data");
const pets = JSON.parse(fs.readFileSync(path.join(dataDirectory, "pets.json"), "utf-8"));

if (!Array.isArray(pets) || pets.length < 500) {
    throw new Error("Incomplete pet data. The update timestamp was not changed.");
}

const metadata = {
    generatedAt: new Date().toISOString(),
    petCount: pets.length
};
const outputPath = path.join(dataDirectory, "pets_metadata.json");
const temporaryPath = outputPath + "." + process.pid + ".tmp";
fs.writeFileSync(temporaryPath, JSON.stringify(metadata, null, 2) + "\n", "utf-8");
fs.renameSync(temporaryPath, outputPath);
console.log(`Pet data updated: ${metadata.generatedAt} (${metadata.petCount} pets)`);
