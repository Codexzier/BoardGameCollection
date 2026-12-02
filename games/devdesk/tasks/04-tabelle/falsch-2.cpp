#include <iostream>
#include <vector>

// Indizes vertauscht und <= als Grenze
void tabelleAusgeben(const std::vector<std::vector<int>>& tabelle) {
    for (std::size_t z = 0; z < tabelle.size(); ++z) {
        for (std::size_t s = 0; s <= tabelle[z].size(); ++s) {
            std::cout << tabelle[s][z] << "\n";
        }
    }
}
