#include <algorithm>
#include <string>
#include <vector>

struct Mitarbeiter {
    std::string abteilung;
    std::string name;
    int alter;
};

void sortieren(std::vector<Mitarbeiter>& liste) {
    std::sort(liste.begin(), liste.end(), [](const Mitarbeiter& a, const Mitarbeiter& b) {
        if (a.abteilung != b.abteilung) {
            return a.abteilung < b.abteilung;
        }
        return a.name < b.name;
    });
}
