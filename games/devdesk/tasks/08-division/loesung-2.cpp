#include <iostream>
#include <stdexcept>

double teilen(double a, double b) {
    if (0.0 == b) throw std::runtime_error("b darf nicht 0 sein");
    return a / b;
}

int main() {
    double werte[] = {2.0, 0.0};
    for (double w : werte) {
        try {
            double r = teilen(10.0, w);
            std::cout << r << std::endl;
        } catch (const std::exception& fehler) {
            std::cerr << fehler.what() << std::endl;
        }
    }
    return 0;
}
